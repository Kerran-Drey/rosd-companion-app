import { DurableObject } from 'cloudflare:workers'
import { FRAME, Room, type LogRow, type Peer, type RoomStore } from './room.ts'

/**
 * The sync server for linked parties, on Cloudflare Workers. Each party is one
 * Durable Object that keeps the party's changes as encrypted bytes. The key is
 * in the invite link, in the part a browser never sends.
 */

interface Env {
  ROOMS: DurableObjectNamespace<PartyRoom>
  /** Sites that may connect, separated by commas. */
  ALLOWED_ORIGINS: string
}

/** Rows are split so that none comes near the storage limit for one value. */
const CHUNK = 1_000_000
const DAY = 24 * 60 * 60 * 1000
/** A party nobody has opened for this long is deleted. A member who returns restores it from their own copy. */
const EXPIRE_AFTER = 365 * DAY

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    const id = /^\/party\/([A-Za-z0-9_-]{22,64})$/.exec(url.pathname)?.[1]
    if (!id) return new Response('Rangers companion sync server is running.\n', { status: url.pathname === '/' ? 200 : 404 })
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket.', { status: 426 })
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
    if (!allowed.includes(request.headers.get('Origin') ?? '')) return new Response('Origin not allowed.', { status: 403 })
    return env.ROOMS.getByName(id).fetch(request)
  },
} satisfies ExportedHandler<Env>

export class PartyRoom extends DurableObject<Env> {
  private readonly room: Room

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.room = new Room(new SqlStore(ctx.storage), () =>
      // A socket that is closing can still be listed.
      ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN).map(peerOf),
    )
    // Answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.room.receive(peerOf(ws), typeof message === 'string' ? message : new Uint8Array(message))
    await this.keep()
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.room.left(peerOf(ws))
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.room.left(peerOf(ws))
  }

  /** Push the expiry back, at most once a day. */
  private async keep(): Promise<void> {
    const at = await this.ctx.storage.getAlarm()
    const next = Date.now() + EXPIRE_AFTER
    if (at === null || at < next - DAY) await this.ctx.storage.setAlarm(next)
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll()
    // The tables are made in the constructor, so start again next time.
    this.ctx.abort('expired')
  }
}

const peers = new WeakMap<WebSocket, Peer>()

/** One peer per socket, so the room can compare them. `ready` survives hibernation with the socket. */
function peerOf(ws: WebSocket): Peer {
  let p = peers.get(ws)
  if (!p) {
    p = {
      send: (data) => {
        try {
          ws.send(data)
        } catch {
          // Closed in the meantime.
        }
      },
      close: (code, reason) => ws.close(code, reason),
      get ready() {
        return ws.deserializeAttachment() === true
      },
      set ready(v: boolean) {
        ws.serializeAttachment(v)
      },
    }
    peers.set(ws, p)
  }
  return p
}

class SqlStore implements RoomStore {
  private readonly storage: DurableObjectStorage
  private readonly sql: SqlStorage

  constructor(storage: DurableObjectStorage) {
    this.storage = storage
    this.sql = storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, epoch TEXT, seq INTEGER, closed INTEGER, rows INTEGER, bytes INTEGER)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS log (seq INTEGER, part INTEGER, type INTEGER, data BLOB, PRIMARY KEY (seq, part)) WITHOUT ROWID')
  }

  private row() {
    return this.sql.exec<{ epoch: string; seq: number; closed: number; rows: number; bytes: number }>('SELECT * FROM meta WHERE id = 1').toArray()[0]
  }

  meta() {
    const m = this.row()
    return m && { epoch: m.epoch, seq: m.seq, closed: !!m.closed }
  }

  size() {
    const m = this.row()
    return { rows: m?.rows ?? 0, bytes: m?.bytes ?? 0 }
  }

  create(epoch: string) {
    this.sql.exec('INSERT INTO meta VALUES (1, ?, 0, 0, 0, 0)', epoch)
  }

  *since(seq: number): Generator<LogRow> {
    let current: { seq: number; type: number; parts: Uint8Array[] } | undefined
    for (const r of this.sql.exec<{ seq: number; type: number; data: ArrayBuffer }>('SELECT seq, type, data FROM log WHERE seq > ? ORDER BY seq, part', seq)) {
      if (current && current.seq !== r.seq) yield { seq: current.seq, type: current.type, data: join(current.parts) }
      if (current?.seq !== r.seq) current = { seq: r.seq, type: r.type, parts: [] }
      current.parts.push(new Uint8Array(r.data))
    }
    if (current) yield { seq: current.seq, type: current.type, data: join(current.parts) }
  }

  append(data: Uint8Array) {
    return this.storage.transactionSync(() => {
      const seq = this.row()!.seq + 1
      this.write(seq, FRAME.update, data)
      this.sql.exec('UPDATE meta SET seq = ?, rows = rows + 1, bytes = bytes + ? WHERE id = 1', seq, data.length)
      return seq
    })
  }

  compact(seq: number, data: Uint8Array) {
    this.storage.transactionSync(() => {
      const covered = this.sql.exec('SELECT 1 FROM log WHERE type = ? AND seq >= ? LIMIT 1', FRAME.snapshot, seq).toArray().length
      if (covered) return
      this.sql.exec('DELETE FROM log WHERE seq <= ?', seq)
      this.write(seq, FRAME.snapshot, data)
      this.sql.exec(
        'UPDATE meta SET rows = (SELECT COUNT(DISTINCT seq) FROM log), bytes = (SELECT SUM(LENGTH(data)) FROM log) WHERE id = 1',
      )
    })
  }

  close() {
    this.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM log')
      this.sql.exec('UPDATE meta SET closed = 1, rows = 0, bytes = 0 WHERE id = 1')
    })
  }

  private write(seq: number, type: number, data: Uint8Array) {
    for (let part = 0; part === 0 || part * CHUNK < data.length; part++) {
      this.sql.exec('INSERT INTO log VALUES (?, ?, ?, ?)', seq, part, type, data.slice(part * CHUNK, (part + 1) * CHUNK))
    }
  }
}

function join(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
