/**
 * One party's room on the sync server: an ordered log of encrypted changes
 * and a relay for messages that are never stored. The server cannot read
 * either. It has no platform code, so the app's tests run it in memory.
 *
 * Text frames are JSON control messages, binary frames are
 * [type: 1 byte][number: 4 bytes, big endian][encrypted payload].
 */

export const FRAME = {
  /** A change. The number is the sender's own id going up, and the log position coming down. */
  update: 1,
  /** The whole party, standing in for every change up to the number. */
  snapshot: 2,
  /** Passed on to the others that are connected now, and never stored. */
  relay: 3,
} as const

export const HEADER = 5
/** Stored bytes per party. */
export const MAX_ROOM_BYTES = 40_000_000
export const MAX_FRAME_BYTES = 16_000_000
export const MAX_PEERS = 24

export type ClientMessage =
  /** `join` opens a party from a link and fails when there is none; `member` also restores one the server lost. */
  | { t: 'hello'; mode: 'join' | 'member'; epoch?: string; since: number }
  /** Deletes the stored party, after it moved to a new link. */
  | { t: 'close' }

export type ServerMessage =
  | { t: 'welcome'; epoch: string }
  /** Every stored change was sent. */
  | { t: 'ready'; seq: number; rows: number; bytes: number }
  | { t: 'ack'; id: number; seq: number; rows: number; bytes: number }
  | { t: 'peers'; n: number }
  | { t: 'missing' }
  | { t: 'closed' }
  | { t: 'error'; code: 'full' | 'busy' | 'bad' }

export interface LogRow {
  seq: number
  type: number
  data: Uint8Array
}

export interface RoomStore {
  meta(): { epoch: string; seq: number; closed: boolean } | undefined
  create(epoch: string): void
  since(seq: number): Iterable<LogRow>
  size(): { rows: number; bytes: number }
  /** Append and return the new position. */
  append(data: Uint8Array): number
  /** Replace every row up to `seq` with one snapshot, unless a snapshot already covers it. */
  compact(seq: number, data: Uint8Array): void
  close(): void
}

export interface Peer {
  send(data: string | Uint8Array): void
  close(code: number, reason: string): void
  /** Set once the peer has said hello and has the whole log. */
  ready: boolean
}

export function frame(type: number, n: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(HEADER + payload.length)
  out[0] = type
  new DataView(out.buffer).setUint32(1, n)
  out.set(payload, HEADER)
  return out
}

export function readFrame(bytes: Uint8Array): { type: number; n: number; payload: Uint8Array } | undefined {
  if (bytes.length < HEADER) return undefined
  return {
    type: bytes[0],
    n: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1),
    payload: bytes.subarray(HEADER),
  }
}

export class Room {
  private readonly store: RoomStore
  /** Every open connection, the sender included. */
  private readonly peers: () => Peer[]

  constructor(store: RoomStore, peers: () => Peer[]) {
    this.store = store
    this.peers = peers
  }

  receive(from: Peer, data: string | Uint8Array): void {
    if (typeof data === 'string') this.control(from, data)
    else this.binary(from, data)
  }

  left(peer: Peer): void {
    if (peer.ready) this.announce(peer)
  }

  private control(from: Peer, text: string): void {
    let m: ClientMessage
    try {
      m = JSON.parse(text) as ClientMessage
    } catch {
      return this.reject(from)
    }
    if (m?.t === 'hello') this.hello(from, m)
    else if (m?.t === 'close' && from.ready) {
      this.store.close()
      for (const p of [...this.peers()]) {
        send(p, { t: 'closed' })
        p.close(1000, 'closed')
      }
    } else this.reject(from)
  }

  private hello(from: Peer, m: Extract<ClientMessage, { t: 'hello' }>): void {
    let meta = this.store.meta()
    if (meta?.closed) return this.refuse(from, { t: 'closed' })
    if (!meta) {
      if (m.mode !== 'member') return this.refuse(from, { t: 'missing' })
      this.store.create(crypto.randomUUID())
      meta = this.store.meta()!
    }
    // Counts the sender too.
    if (this.peers().length > MAX_PEERS) return this.refuse(from, { t: 'error', code: 'busy' })
    send(from, { t: 'welcome', epoch: meta.epoch })
    const since = m.epoch === meta.epoch && Number.isInteger(m.since) ? m.since : 0
    for (const row of this.store.since(since)) from.send(frame(row.type, row.seq, row.data))
    send(from, { t: 'ready', seq: meta.seq, ...this.store.size() })
    from.ready = true
    this.announce()
  }

  private binary(from: Peer, bytes: Uint8Array): void {
    const f = readFrame(bytes)
    if (!from.ready || !f || bytes.length > MAX_FRAME_BYTES) return this.reject(from)
    if (f.type === FRAME.relay) {
      for (const p of this.others(from)) p.send(bytes)
    } else if (f.type === FRAME.update) {
      if (this.store.size().bytes + f.payload.length > MAX_ROOM_BYTES) return send(from, { t: 'error', code: 'full' })
      const seq = this.store.append(f.payload)
      send(from, { t: 'ack', id: f.n, seq, ...this.store.size() })
      const out = frame(FRAME.update, seq, f.payload)
      for (const p of this.others(from)) p.send(out)
    } else if (f.type === FRAME.snapshot) {
      if (f.n > (this.store.meta()?.seq ?? 0)) return this.reject(from)
      this.store.compact(f.n, f.payload)
    } else this.reject(from)
  }

  private others(from: Peer): Peer[] {
    return this.peers().filter((p) => p !== from && p.ready)
  }

  private announce(except?: Peer): void {
    const ready = this.peers().filter((p) => p.ready && p !== except)
    for (const p of ready) send(p, { t: 'peers', n: ready.length })
  }

  private refuse(p: Peer, m: ServerMessage): void {
    send(p, m)
    p.close(1000, m.t)
  }

  private reject(p: Peer): void {
    this.refuse(p, { t: 'error', code: 'bad' })
  }
}

const send = (p: Peer, m: ServerMessage) => p.send(JSON.stringify(m))
