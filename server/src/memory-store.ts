import { FRAME, type LogRow, type RoomStore } from './room.ts'

/** A room's log in memory, for tests. */
export class MemoryStore implements RoomStore {
  rows: LogRow[] = []
  private state: { epoch: string; seq: number; closed: boolean } | undefined

  meta() {
    return this.state && { ...this.state }
  }
  create(epoch: string) {
    this.state = { epoch, seq: 0, closed: false }
    this.rows = []
  }
  since(seq: number) {
    return this.rows.filter((r) => r.seq > seq)
  }
  size() {
    return { rows: this.rows.length, bytes: this.rows.reduce((a, r) => a + r.data.length, 0) }
  }
  append(data: Uint8Array) {
    const seq = ++this.state!.seq
    this.rows.push({ seq, type: FRAME.update, data: data.slice() })
    return seq
  }
  compact(seq: number, data: Uint8Array) {
    if (this.rows.some((r) => r.type === FRAME.snapshot && r.seq >= seq)) return
    this.rows = [{ seq, type: FRAME.snapshot, data: data.slice() }, ...this.rows.filter((r) => r.seq > seq)]
  }
  close() {
    this.state!.closed = true
    this.rows = []
  }
}
