/** Checks the running server (npm run dev) against the protocol, storage included: node test.mjs */
import assert from 'node:assert/strict'
import { FRAME, frame, readFrame } from './src/room.ts'

const url = process.argv[2] ?? 'ws://localhost:8787'
const id = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')

function open(mode, more = {}) {
  const ws = new WebSocket(`${url}/party/${id}`, { headers: { Origin: 'http://localhost:4173' } })
  ws.binaryType = 'arraybuffer'
  const got = []
  const waiting = []
  ws.onmessage = ({ data }) => {
    const m = typeof data === 'string' ? (data === 'pong' ? { t: 'pong' } : JSON.parse(data)) : { t: 'frame', ...readFrame(new Uint8Array(data)) }
    got.push(m)
    for (const w of [...waiting]) w()
  }
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', mode, since: 0, ...more }))
  const next = (match) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No answer; got ${JSON.stringify(got.map((g) => g.t))}`)), 5000)
      const look = () => {
        const m = got.find(match)
        if (!m) return
        got.splice(got.indexOf(m), 1)
        clearTimeout(timer)
        waiting.splice(waiting.indexOf(look), 1)
        resolve(m)
      }
      waiting.push(look)
      look()
    })
  return { ws, got, next }
}

const bytes = (n, fill) => new Uint8Array(n).fill(fill)
const is = (t) => (m) => m.t === t

const stranger = open('join')
await stranger.next(is('missing'))

const a = open('member')
const { epoch } = await a.next(is('welcome'))
await a.next(is('ready'))
const b = open('join')
await b.next(is('ready'))
await a.next((m) => m.t === 'peers' && m.n === 2)

a.ws.send(frame(FRAME.update, 1, bytes(10, 1)))
assert.equal((await a.next(is('ack'))).seq, 1)
assert.deepEqual((await b.next(is('frame'))).payload, bytes(10, 1))
// Larger than one stored row.
const big = crypto.getRandomValues(new Uint8Array(60_000))
const large = new Uint8Array(2_500_000).map((_, i) => big[i % big.length])
a.ws.send(frame(FRAME.update, 2, large))
assert.deepEqual(await a.next(is('ack')), { t: 'ack', id: 2, seq: 2, rows: 2, bytes: 2_500_010 })
await b.next(is('frame'))
b.ws.send(frame(FRAME.relay, 0, bytes(5, 9)))
assert.equal((await a.next(is('frame'))).type, FRAME.relay)
b.ws.send('ping')
await b.next(is('pong'))
assert.equal(a.got.filter(is('frame')).length, 0, 'nothing is echoed to its sender')
assert.equal(b.got.filter(is('frame')).length, 0)

const c = open('member', { epoch, since: 1 })
const late = await c.next(is('frame'))
assert.equal(late.n, 2)
assert.deepEqual(late.payload, large)
assert.equal((await c.next(is('ready'))).seq, 2)
assert.equal(c.got.filter(is('frame')).length, 0, 'the relayed message was not stored')

a.ws.send(frame(FRAME.snapshot, 2, bytes(20, 7)))
a.ws.send(frame(FRAME.update, 3, bytes(3, 3)))
assert.deepEqual(await a.next(is('ack')), { t: 'ack', id: 3, seq: 3, rows: 2, bytes: 23 })
const d = open('join')
assert.deepEqual([(await d.next(is('frame'))).type, (await d.next(is('frame'))).n], [FRAME.snapshot, 3])

assert.equal((await fetch(`${url.replace('ws', 'http')}/party/${id}`)).status, 426)
const foreign = new WebSocket(`${url}/party/${id}`, { headers: { Origin: 'https://example.org' } })
assert.equal(await new Promise((r) => ((foreign.onopen = () => r('open')), (foreign.onerror = () => r('refused')))), 'refused')

a.ws.send(JSON.stringify({ t: 'close' }))
await b.next(is('closed'))
await open('member', { epoch, since: 3 }).next(is('closed'))
console.log('Sync server works.')
process.exit(0)
