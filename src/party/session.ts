import * as Y from 'yjs'
import { FRAME, frame, readFrame, type ClientMessage, type ServerMessage } from '../../server/src/room.ts'
import type { PartyRow } from '../storage/db.ts'
import { rangerRecordSchema, type RangerRecord } from '../storage/rangers.ts'
import {
  campaignStateSchema,
  currentScenarioSchema,
  emptyCampaign,
  emptyScenario,
  type CampaignState,
  type CurrentScenario,
} from '../storage/table.ts'
import { hashText, readParts, type Part, type PartRef, type PartyContent } from './content.ts'
import { deriveKeys, inviteLink, newSecret, seal, unseal, type PartyKeys } from './crypto.ts'
import { applyChanges, putRecord, recordToY } from './doc.ts'

/**
 * One device's part in a linked party: the shared document, kept on the device
 * and synced through the server whenever there is a connection.
 */

export type LinkStatus =
  | 'connecting'
  | 'online'
  /** Not reachable now; trying again. */
  | 'offline'
  /** The link leads to no party. */
  | 'missing'
  /** A member replaced the link. */
  | 'closed'
  /** Over the server's size limit. */
  | 'full'

export interface PartyState {
  status: LinkStatus
  /** Devices connected now, this one included. */
  peers: number
  /** Changes here that the server does not have yet. */
  unsent: boolean
  name: string
  link: string
  /** Set once the party's data arrived. */
  joined: boolean
  /** The party plays with this device's content. */
  sharesContent: boolean
  /** Undefined until the party's content first arrived. */
  content: PartyContent | undefined
  /** Parts still to come from another member. */
  partsMissing: number
  /** The content needs a newer app than this one. */
  contentUnreadable: boolean
  rangers: RangerRecord[]
  campaign: CampaignState
  scenario: CurrentScenario
}

/** The parts of WebSocket that are used, so tests can connect without a network. */
export interface Socket {
  binaryType: string
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: (() => void) | null
  send(data: string | Uint8Array<ArrayBuffer>): void
  close(): void
}

export interface SessionOptions {
  connect: (room: string) => Socket
  save: (row: PartyRow) => Promise<void>
  /** Parts received from other members. */
  loadParts: () => Promise<Part[]>
  saveParts: (parts: Part[]) => Promise<void>
  /** Keeps tabs of the same browser in step. */
  tabs?: boolean
  /** Shorter waits in tests. */
  timing?: Partial<typeof TIMING>
}

const TIMING = {
  /** Edits are collected this long before they are sent. */
  send: 400,
  save: 1000,
  /** Between two requests for content. */
  ask: 8000,
  /** Members wait a random part of this before answering, so that one answer is enough. */
  answer: 600,
  retry: 1000,
  retryMax: 30_000,
  ping: 25_000,
  pong: 10_000,
}

/** Rows in the server's log before a member replaces them with one snapshot. */
const COMPACT_ROWS = 200
const COMPACT_BYTES = 8_000_000

type RelayHeader = { t: 'need'; hashes: string[] } | { t: 'part'; kind: PartRef['kind']; name: string; hash: string }

const merge = (a: Uint8Array | undefined, b: Uint8Array | undefined) => (a && b ? Y.mergeUpdates([a, b]) : (a ?? b))

export function newRow(over: Partial<PartyRow> = {}): PartyRow {
  return {
    id: 'current',
    secret: newSecret(),
    deviceId: crypto.randomUUID(),
    joined: false,
    seq: 0,
    doc: Y.encodeStateAsUpdate(new Y.Doc()),
    mine: [],
    started: false,
    content: [],
    ...over,
  }
}

export interface PartySeed {
  name: string
  rangers: RangerRecord[]
  campaign: CampaignState
  scenario: CurrentScenario
}

/** A new party holding the given data. Its content follows from `setOwnContent`. */
export function seedRow(seed: PartySeed): PartyRow {
  const row = newRow({ joined: true, started: true, mine: seed.rangers.map((r) => r.id) })
  const doc = new Y.Doc()
  doc.transact(() => {
    doc.getMap('info').set('name', seed.name)
    doc.getMap('content').set('host', row.deviceId)
    putRecord(doc.getMap('campaign'), seed.campaign)
    putRecord(doc.getMap('scenario'), seed.scenario)
    for (const r of seed.rangers) doc.getMap('rangers').set(r.id, recordToY(r))
  })
  row.doc = Y.encodeStateAsUpdate(doc)
  row.outbox = row.doc
  doc.destroy()
  return row
}

export class PartySession {
  readonly row: PartyRow
  private readonly options: SessionOptions
  private readonly timing: typeof TIMING
  private readonly doc = new Y.Doc()
  private readonly rangers: Y.Map<Y.Map<unknown>>
  private readonly rangerCache = new Map<string, RangerRecord | undefined>()
  private readonly listeners = new Set<() => void>()
  private state: PartyState | undefined

  private keys: PartyKeys | undefined
  private socket: Socket | undefined
  private status: LinkStatus = 'connecting'
  private peers = 0
  private stopped = false
  private tries = 0
  private messageId = 0
  private inflight: { id: number; update: Uint8Array } | undefined
  private triedCompacting = false
  /** Incoming messages are handled one at a time, as decrypting takes a moment. */
  private queue: Promise<void> = Promise.resolve()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private channel: BroadcastChannel | undefined

  /** This device's own content by hash, which it can hand to others. */
  private own = new Map<string, Part>()
  private received = new Map<string, Part>()
  private content: PartyContent | undefined
  private contentKey: string | undefined
  private contentUnreadable = false
  private readonly answered = new Map<string, number>()

  constructor(row: PartyRow, options: SessionOptions) {
    this.row = row
    this.options = options
    this.timing = { ...TIMING, ...options.timing }
    this.rangers = this.doc.getMap('rangers')
    Y.applyUpdate(this.doc, row.doc, 'load')
    this.rangers.observeDeep((events) => {
      for (const e of events) {
        if (e.path.length) this.rangerCache.delete(String(e.path[0]))
        else for (const id of e.changes.keys.keys()) this.rangerCache.delete(id)
      }
    })
    this.doc.on('update', (update: Uint8Array, origin: unknown) => this.onUpdate(update, origin))
  }

  async start(): Promise<void> {
    for (const p of await this.options.loadParts()) this.received.set(p.hash, p)
    this.useContent()
    this.keys = await deriveKeys(this.row.secret)
    if (this.stopped) return
    if (this.options.tabs && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`rosd-party-${this.keys.room}`)
      this.channel.onmessage = (e: MessageEvent<Uint8Array>) => Y.applyUpdate(this.doc, e.data, 'tab')
    }
    this.connect()
  }

  /** Stop syncing. Saves first unless the party is being left. */
  async stop(save = true): Promise<void> {
    if (save) await this.saveNow()
    this.stopped = true
    for (const t of this.timers.values()) clearTimeout(t)
    this.timers.clear()
    this.channel?.close()
    this.dropSocket()
    this.listeners.clear()
  }

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }

  getState = (): PartyState => (this.state ??= this.buildState())

  // --- Editing ---------------------------------------------------------------

  /** Write the fields that differ between the ranger the player saw and the new one. */
  updateRanger(next: RangerRecord, base: RangerRecord): void {
    const map = this.rangers.get(next.id)
    if (map) this.edit(() => applyChanges(map, base, next))
  }

  addRanger(r: RangerRecord): void {
    if (!this.row.mine.includes(r.id)) this.row.mine.push(r.id)
    this.edit(() => this.rangers.set(r.id, recordToY(r)))
  }

  removeRanger(id: string): void {
    this.edit(() => this.rangers.delete(id))
  }

  setCampaign(f: (c: CampaignState) => CampaignState): void {
    const base = this.getState().campaign
    this.edit(() => applyChanges(this.doc.getMap('campaign'), base, f(base)))
  }

  setScenario(f: (s: CurrentScenario) => CurrentScenario): void {
    const base = this.getState().scenario
    this.edit(() => applyChanges(this.doc.getMap('scenario'), base, f(base)))
  }

  setName(name: string): void {
    this.edit(() => this.doc.getMap('info').set('name', name))
  }

  private edit(f: () => void): void {
    this.doc.transact(f, 'local')
  }

  // --- Content ---------------------------------------------------------------

  private get host(): boolean {
    return this.doc.getMap('content').get('host') === this.row.deviceId
  }

  private get wanted(): PartRef[] {
    return (this.doc.getMap('content').get('parts') as PartRef[] | undefined) ?? []
  }

  /** The content on this device. When this device shares its content, the party gets the new list. */
  setOwnContent(parts: Part[]): void {
    this.own = new Map(parts.map((p) => [p.hash, p]))
    if (this.host) this.publishContent()
    this.useContent()
    this.changed()
  }

  /** Make the party play with this device's content from now on. */
  shareOwnContent(): void {
    this.edit(() => this.doc.getMap('content').set('host', this.row.deviceId))
    this.publishContent()
  }

  private publishContent(): void {
    const parts = [...this.own.values()].map(({ kind, name, hash }) => ({ kind, name, hash }))
    if (parts.map((p) => p.hash).join() === this.wanted.map((p) => p.hash).join()) return
    this.edit(() => this.doc.getMap('content').set('parts', parts))
  }

  private partsMissing(): PartRef[] {
    return this.wanted.filter((p) => !this.own.has(p.hash) && !this.received.has(p.hash))
  }

  /** Switch to the listed content once all of it is here. Until then the last complete content stays. */
  private useContent(): void {
    if (this.host) return
    const complete = this.wanted.length > 0 && this.partsMissing().length === 0
    const use = complete ? this.wanted : this.row.content
    const key = use.map((p) => p.hash).join()
    if (!use.length || key === this.contentKey) return
    const parts = use.flatMap((p) => this.own.get(p.hash) ?? this.received.get(p.hash) ?? [])
    if (parts.length < use.length) return
    this.contentKey = key
    try {
      this.content = readParts(parts)
      this.contentUnreadable = false
    } catch (e) {
      console.warn('Party content could not be read', e)
      this.contentUnreadable = true
      return
    }
    this.row.content = use
    this.received = new Map(parts.map((p) => [p.hash, p]))
    void this.options.saveParts(parts).catch((e: unknown) => console.warn('Party content could not be saved', e))
    this.saveSoon()
  }

  /** Ask connected members for content that is not here yet, until it is. */
  private askForContent(): void {
    clearTimeout(this.timers.get('ask'))
    const hashes = this.partsMissing().map((p) => p.hash)
    if (this.host || !hashes.length || this.status !== 'online') return
    if (this.peers > 1) void this.relay({ t: 'need', hashes })
    this.after('ask', this.timing.ask, () => this.askForContent())
  }

  private async relay(header: RelayHeader, body = ''): Promise<void> {
    const socket = this.socket
    const h = new TextEncoder().encode(`${JSON.stringify(header)}\n${body}`)
    const sealed = await seal(this.keys!, 'relay', h)
    if (socket && socket === this.socket && this.status === 'online') socket.send(frame(FRAME.relay, 0, sealed) as Uint8Array<ArrayBuffer>)
  }

  private async onRelay(sealed: Uint8Array): Promise<void> {
    const message = new TextDecoder().decode(await unseal(this.keys!, 'relay', sealed))
    const cut = message.indexOf('\n')
    const header = JSON.parse(message.slice(0, cut)) as RelayHeader
    if (header.t === 'need') {
      for (const hash of header.hashes) {
        const part = this.own.get(hash) ?? this.received.get(hash)
        if (!part || this.timers.has(`answer:${hash}`)) continue
        const asked = Date.now()
        this.after(`answer:${hash}`, Math.random() * this.timing.answer, () => {
          // Another member was faster.
          if ((this.answered.get(hash) ?? 0) >= asked) return
          void this.relay({ t: 'part', kind: part.kind, name: part.name, hash }, part.json)
        })
      }
    } else if (header.t === 'part') {
      this.answered.set(header.hash, Date.now())
      if (!this.partsMissing().some((p) => p.hash === header.hash)) return
      const json = message.slice(cut + 1)
      if ((await hashText(json)) !== header.hash) return
      this.received.set(header.hash, { kind: header.kind, name: header.name, hash: header.hash, json })
      this.useContent()
      this.changed()
    }
  }

  // --- Syncing ---------------------------------------------------------------

  /** Try the server right away, such as when the device is back online. */
  reconnect(): void {
    if (this.status === 'offline' && this.keys && !this.stopped) {
      this.tries = 0
      this.connect()
    }
  }

  /** Delete the party on the server, before it moves to a new link. Resolves once it is gone. */
  closeOnServer(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.status === 'closed') return resolve()
      if (this.status !== 'online') return reject(new Error('Connect to the internet first.'))
      const off = this.subscribe(() => {
        if (this.status === 'online') return
        off()
        if (this.status === 'closed') resolve()
        else reject(new Error('The connection was lost. Try again.'))
      })
      this.control({ t: 'close' })
    })
  }

  /** The same party under a new secret. */
  movedRow(): PartyRow {
    const doc = Y.encodeStateAsUpdate(this.doc)
    return { ...this.row, secret: newSecret(), epoch: undefined, seq: 0, joined: true, doc, outbox: doc }
  }

  private connect(): void {
    clearTimeout(this.timers.get('retry'))
    this.dropSocket()
    this.setStatus('connecting')
    let socket: Socket
    try {
      socket = this.options.connect(this.keys!.room)
    } catch {
      return this.lost()
    }
    this.socket = socket
    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      this.control({ t: 'hello', mode: this.row.joined ? 'member' : 'join', epoch: this.row.epoch, since: this.row.seq })
      this.beat()
    }
    socket.onmessage = ({ data }) => {
      this.beat()
      if (data === 'pong') return
      this.queue = this.queue.then(async () => {
        if (socket !== this.socket) return
        try {
          await this.receive(data as string | ArrayBuffer)
        } catch (e) {
          console.warn('Party message could not be read', e)
        }
      })
    }
    // Queued too, so that a last message is handled before it.
    socket.onclose = () => {
      this.queue = this.queue.then(() => {
        if (socket === this.socket) this.lost()
      })
    }
  }

  private control(m: ClientMessage): void {
    this.socket?.send(JSON.stringify(m))
  }

  /** Ping when it is quiet, and give up on a connection that does not answer. */
  private beat(): void {
    clearTimeout(this.timers.get('pong'))
    this.after('ping', this.timing.ping, () => {
      this.socket?.send('ping')
      this.after('pong', this.timing.pong, () => this.lost())
    })
  }

  private dropSocket(): void {
    const s = this.socket
    this.socket = undefined
    if (s) {
      s.onopen = s.onmessage = s.onclose = null
      s.close()
    }
    clearTimeout(this.timers.get('ping'))
    clearTimeout(this.timers.get('pong'))
    // Sending something twice does no harm; losing it would.
    if (this.inflight) this.row.outbox = merge(this.inflight.update, this.row.outbox)
    this.inflight = undefined
    this.peers = 0
  }

  private lost(): void {
    this.dropSocket()
    if (this.stopped) return
    if (this.status === 'connecting' || this.status === 'online' || this.status === 'offline') this.setStatus('offline')
    if (this.status !== 'offline' && this.status !== 'full') return
    const wait = Math.min(this.timing.retryMax, this.timing.retry * 2 ** this.tries++)
    this.after('retry', wait * (0.5 + Math.random() / 2), () => this.connect())
  }

  private async receive(data: string | ArrayBuffer): Promise<void> {
    if (typeof data === 'string') return this.onControl(JSON.parse(data) as ServerMessage)
    const f = readFrame(new Uint8Array(data))
    if (!f) return
    if (f.type === FRAME.relay) return this.onRelay(f.payload)
    try {
      Y.applyUpdate(this.doc, await unseal(this.keys!, 'state', f.payload), 'remote')
    } finally {
      this.row.seq = Math.max(this.row.seq, f.n)
    }
  }

  private onControl(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        if (m.epoch !== this.row.epoch) {
          // The server lost the party, so it needs everything again.
          if (this.row.epoch !== undefined) this.row.outbox = Y.encodeStateAsUpdate(this.doc)
          this.row.epoch = m.epoch
          this.row.seq = 0
        }
        break
      case 'ready':
        this.row.seq = Math.max(this.row.seq, m.seq)
        this.row.joined = true
        this.tries = 0
        this.setStatus('online')
        this.saveSoon()
        this.compact(m.rows, m.bytes)
        void this.flush()
        this.askForContent()
        break
      case 'ack':
        this.row.seq = Math.max(this.row.seq, m.seq)
        if (this.inflight?.id === m.id) this.inflight = undefined
        this.triedCompacting = false
        if (this.status === 'full') this.setStatus('online')
        this.compact(m.rows, m.bytes)
        this.saveSoon()
        void this.flush()
        this.changed()
        break
      case 'peers':
        this.peers = m.n
        this.askForContent()
        this.changed()
        break
      case 'missing':
      case 'closed':
        this.setStatus(m.t)
        this.dropSocket()
        break
      case 'error':
        if (m.code !== 'full') break
        this.row.outbox = merge(this.inflight?.update, this.row.outbox)
        this.inflight = undefined
        if (this.triedCompacting) this.setStatus('full')
        else {
          this.triedCompacting = true
          this.compact(Infinity, Infinity)
          this.after('flush', this.timing.send, () => void this.flush())
        }
    }
  }

  /** Replace the server's list of changes with one snapshot when it gets long. */
  private compact(rows: number, bytes: number): void {
    if (rows <= COMPACT_ROWS && (rows <= 20 || bytes <= COMPACT_BYTES)) return
    const socket = this.socket
    const { seq } = this.row
    void seal(this.keys!, 'state', Y.encodeStateAsUpdate(this.doc)).then((sealed) => {
      if (socket && socket === this.socket) socket.send(frame(FRAME.snapshot, seq, sealed) as Uint8Array<ArrayBuffer>)
    })
  }

  private onUpdate(update: Uint8Array, origin: unknown): void {
    if (origin === 'load') return
    if (origin !== 'remote') {
      this.row.outbox = merge(this.row.outbox, update)
      if (origin === 'local') this.channel?.postMessage(update)
      if (!this.timers.has('flush')) this.after('flush', this.timing.send, () => void this.flush())
    }
    this.saveSoon()
    this.useContent()
    if (origin !== 'local') this.askForContent()
    this.changed()
  }

  private async flush(): Promise<void> {
    // Over the limit it still tries after an edit, which may have freed space.
    if ((this.status !== 'online' && this.status !== 'full') || this.inflight || !this.row.outbox) return
    const update = this.row.outbox
    const socket = this.socket
    const id = ++this.messageId
    this.inflight = { id, update }
    this.row.outbox = undefined
    const sealed = await seal(this.keys!, 'state', update)
    if (socket && socket === this.socket) socket.send(frame(FRAME.update, id, sealed) as Uint8Array<ArrayBuffer>)
  }

  // --- State -----------------------------------------------------------------

  private setStatus(s: LinkStatus): void {
    this.status = s
    this.changed()
  }

  private changed(): void {
    this.state = undefined
    for (const f of [...this.listeners]) f()
  }

  private buildState(): PartyState {
    const parse = <T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: T } }, name: string, empty: () => T): T => {
      const r = schema.safeParse(this.doc.getMap(name).toJSON())
      return r.success ? (r.data as T) : empty()
    }
    return {
      status: this.status,
      peers: this.peers,
      unsent: !!(this.inflight || this.row.outbox),
      name: String(this.doc.getMap('info').get('name') ?? ''),
      link: this.row.secret,
      joined: this.row.joined,
      sharesContent: this.host,
      content: this.content,
      partsMissing: this.host ? 0 : this.partsMissing().length,
      contentUnreadable: this.contentUnreadable,
      rangers: [...this.rangers.keys()]
        .flatMap((id) => this.ranger(id) ?? [])
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
      campaign: parse(campaignStateSchema, 'campaign', emptyCampaign),
      scenario: parse(currentScenarioSchema, 'scenario', emptyScenario),
    }
  }

  /** Undefined for a ranger that a newer version of the app saved in a way this one cannot read. */
  private ranger(id: string): RangerRecord | undefined {
    if (!this.rangerCache.has(id)) this.rangerCache.set(id, rangerRecordSchema.safeParse(this.rangers.get(id)!.toJSON()).data)
    return this.rangerCache.get(id)
  }

  /** Save shortly; changes in between are saved together. */
  private saveSoon(): void {
    if (!this.timers.has('save')) this.after('save', this.timing.save, () => void this.saveNow())
  }

  async saveNow(): Promise<void> {
    if (this.stopped) return
    clearTimeout(this.timers.get('save'))
    this.timers.delete('save')
    await this.options
      .save({ ...this.row, doc: Y.encodeStateAsUpdate(this.doc), outbox: merge(this.inflight?.update, this.row.outbox) })
      .catch((e: unknown) => console.warn('The party could not be saved on this device', e))
  }

  private after(name: string, ms: number, f: () => void): void {
    clearTimeout(this.timers.get(name))
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name)
        f()
      }, ms),
    )
  }
}

export const linkOf = (s: PartyState) => inviteLink(s.link)
