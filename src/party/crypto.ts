/**
 * Everything a party sends is encrypted on the device. One secret, carried in
 * the part of the invite link that browsers never send, gives both the room's
 * address on the sync server and the key. The server only learns the address.
 */

type Bytes = Uint8Array<ArrayBuffer>

export interface PartyKeys {
  room: string
  key: CryptoKey
}

/** What a message is for, so that the server cannot pass one kind off as another. */
export type Purpose = 'state' | 'relay'

const text = (s: string) => new TextEncoder().encode(s) as Bytes
const IV = 12

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): Bytes {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
}

export function newSecret(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}

export async function deriveKeys(secret: string): Promise<PartyKeys> {
  const base = await crypto.subtle.importKey('raw', fromBase64Url(secret), 'HKDF', false, ['deriveBits', 'deriveKey'])
  const hkdf = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: text(`rosd-companion/${info}`) })
  const room = new Uint8Array(await crypto.subtle.deriveBits(hkdf('room'), base, 192))
  const key = await crypto.subtle.deriveKey(hkdf('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { room: toBase64Url(room), key }
}

async function pipe(bytes: Bytes, through: CompressionStream | DecompressionStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer())
}

/** Compress when it helps, then encrypt. */
export async function seal(keys: PartyKeys, purpose: Purpose, data: Uint8Array): Promise<Bytes> {
  const plain = data as Bytes
  const zipped = plain.length > 512 ? await pipe(plain, new CompressionStream('gzip')) : undefined
  const useZip = !!zipped && zipped.length < plain.length
  const body = useZip ? zipped : plain
  const tagged = new Uint8Array(body.length + 1)
  tagged[0] = useZip ? 1 : 0
  tagged.set(body, 1)
  const iv = crypto.getRandomValues(new Uint8Array(IV))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text(purpose) }, keys.key, tagged))
  const out = new Uint8Array(IV + sealed.length)
  out.set(iv)
  out.set(sealed, IV)
  return out
}

/** Throws when the message was made with another key, for another purpose, or changed on the way. */
export async function unseal(keys: PartyKeys, purpose: Purpose, sealed: Uint8Array): Promise<Bytes> {
  const s = sealed as Bytes
  const tagged = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.slice(0, IV), additionalData: text(purpose) }, keys.key, s.slice(IV)),
  )
  const body = tagged.slice(1)
  return tagged[0] === 1 ? pipe(body, new DecompressionStream('gzip')) : body
}

const PARAM = 'party'

export function inviteLink(secret: string, page: string = location.href): string {
  const url = new URL(page)
  url.search = ''
  url.hash = `${PARAM}=${secret}`
  return url.href
}

/** The secret in an invite link, or in anything a player pasted that holds one. */
export function secretFrom(input: string): string | undefined {
  const s = input.trim()
  return new RegExp(`(?:^|[#&?])${PARAM}=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])`).exec(s)?.[1] ?? /^[A-Za-z0-9_-]{43}$/.exec(s)?.[0]
}
