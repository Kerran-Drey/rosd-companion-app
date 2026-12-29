import * as Y from 'yjs'
import { FRAME, frame, readFrame, type ClientMessage, type ServerMessage } from '../../server/src/room.ts'
import type { PartyRow } from '../storage/db.ts'
import { rangerRecordSchema, type RangerRecord } from '../storage/rangers.ts'
import {
  campaignStateSchema,
  currentScenarioSchema,
  emptyCampaign,
  emptyScenario,
  quickNotesSchema,
  type CampaignState,
  type CurrentScenario,
  type EnemyPortraits,
  type QuickNotes,
} from '../storage/table.ts'
import type { Changes, Homebrew, HomebrewEdit, Label, Shared } from './content.ts'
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
  /** Whether the homebrew of the player who started the party is in it. Not yet in one from before that. */
  shared: boolean
  homebrew: Homebrew
  changes: Changes
  labels: Record<string, Label>
  /** The books of the player who started the party: pack id to name. */
  books: Record<string, string>
  notes: QuickNotes
  portraits: EnemyPortraits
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
  /** Keeps tabs of the same browser in step. */
  tabs?: boolean
  /** Shorter waits in tests. */
  timing?: Partial<typeof TIMING>
}

const TIMING = {
  /** Edits are collected this long before they are sent. */
  send: 400,
  save: 1000,
  retry: 1000,
  retryMax: 30_000,
  ping: 25_000,
  pong: 10_000,
}

/** Rows in the server's log before a member replaces them with one snapshot. */
const COMPACT_ROWS = 200
const COMPACT_BYTES = 8_000_000

const CACHED = ['homebrew', 'changes', 'labels', 'books', 'notes', 'portraits'] as const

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
    ...over,
  }
}

/** What a player adds to a party besides rangers. */
export interface Contribution extends Shared {
  notes: QuickNotes
  portraits: EnemyPortraits
}

export interface PartySeed extends Contribution {
  name: string
  rangers: RangerRecord[]
  campaign: CampaignState
  scenario: CurrentScenario
}

type Records = Y.Map<Y.Map<unknown>>

/** Add what the party does not have yet. What it has stays as it is. */
function contribute(doc: Y.Doc, { homebrew, changes, notes, portraits }: Contribution): void {
  const entries: Records = doc.getMap('homebrew')
  for (const [id, entry] of Object.entries(homebrew)) if (!entries.has(id)) entries.set(id, recordToY(entry as object))
  const fields = doc.getMap('changes')
  const entryOf = (key: string) => key.slice(0, key.lastIndexOf('|'))
  const changed = new Set([...fields.keys()].map(entryOf))
  for (const [key, change] of Object.entries(changes)) if (!changed.has(entryOf(key))) fields.set(key, change)
  const pictures = doc.getMap('portraits')
  for (const [hash, src] of Object.entries(portraits)) if (!pictures.has(hash)) pictures.set(hash, src)
  const list: Records = doc.getMap('notes')
  putNotes(list, notes.filter((n) => !list.has(n.id)))
}

function putNotes(list: Records, notes: QuickNotes): void {
  // `at` keeps them in the order they were made.
  const now = Date.now()
  notes.forEach((n, i) => list.set(n.id, recordToY({ ...n, at: now + i / 1000 })))
}

/** A new party holding the given data. */
export function seedRow(seed: PartySeed): PartyRow {
  const row = newRow({ joined: true, started: true, mine: seed.rangers.map((r) => r.id) })
  const doc = new Y.Doc()
  doc.transact(() => {
    doc.getMap('info').set('name', seed.name)
    doc.getMap('info').set('shared', true)
    contribute(doc, seed)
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

  /** Parts of the state that stay the same object until they change. */
  private readonly cache = new Map<string, unknown>()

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
    for (const name of CACHED) this.doc.getMap(name).observeDeep(() => this.cache.delete(name))
    this.doc.on('update', (update: Uint8Array, origin: unknown) => this.onUpdate(update, origin))
  }

  async start(): Promise<void> {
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

  /** Add homebrew, notes and pictures of this device, where the party has none of the same. */
  contribute(c: Contribution): void {
    this.edit(() => {
      contribute(this.doc, c)
      if (this.row.started) this.doc.getMap('info').set('shared', true)
    })
  }

  editHomebrew({ put, remove, changes, undo }: HomebrewEdit): void {
    this.edit(() => {
      const entries: Records = this.doc.getMap('homebrew')
      for (const { id, base, next } of put) {
        const map = entries.get(id)
        if (map && base) applyChanges(map, base, next)
        else entries.set(id, recordToY(next))
      }
      for (const id of remove) entries.delete(id)
      const fields = this.doc.getMap('changes')
      for (const key of undo) if (!changes[key]) fields.delete(key)
      for (const [key, change] of Object.entries(changes)) fields.set(key, change)
    })
  }

  addLabels(labels: Record<string, Label>): void {
    this.edit(() => {
      for (const [id, label] of Object.entries(labels)) this.doc.getMap('labels').set(id, label)
    })
  }

  setBooks(books: Record<string, string>): void {
    const base = this.getState().books
    this.edit(() => applyChanges(this.doc.getMap('books'), base, books))
  }

  setNotes(f: (n: QuickNotes) => QuickNotes): void {
    const base = this.getState().notes
    const next = f(base)
    this.edit(() => {
      const list: Records = this.doc.getMap('notes')
      for (const n of base) {
        const now = next.find((x) => x.id === n.id)
        const map = list.get(n.id)
        if (!now) list.delete(n.id)
        else if (map) applyChanges(map, n, now)
      }
      putNotes(list, next.filter((n) => !base.some((x) => x.id === n.id)))
    })
  }

  setPortraits(f: (p: EnemyPortraits) => EnemyPortraits): void {
    const base = this.getState().portraits
    this.edit(() => applyChanges(this.doc.getMap('portraits'), base, f(base)))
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
    if (f.type !== FRAME.update && f.type !== FRAME.snapshot) return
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
      shared: !!this.doc.getMap('info').get('shared'),
      homebrew: this.cached('homebrew', (v) => v as Homebrew),
      changes: this.cached('changes', (v) => v as Changes),
      labels: this.cached('labels', (v) => v as Record<string, Label>),
      books: this.cached('books', (v) => v as Record<string, string>),
      portraits: this.cached('portraits', (v) => v as EnemyPortraits),
      notes: this.cached('notes', (v) => {
        const list = Object.values(v as Record<string, { at?: number }>).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
        return quickNotesSchema.safeParse(list).data ?? []
      }),
      rangers: [...this.rangers.keys()]
        .flatMap((id) => this.ranger(id) ?? [])
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
      campaign: parse(campaignStateSchema, 'campaign', emptyCampaign),
      scenario: parse(currentScenarioSchema, 'scenario', emptyScenario),
    }
  }

  private cached<T>(name: (typeof CACHED)[number], read: (v: unknown) => T): T {
    if (!this.cache.has(name)) this.cache.set(name, read(this.doc.getMap(name).toJSON()))
    return this.cache.get(name) as T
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
