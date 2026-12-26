import { contentPackSchema, type ContentPack } from '../content/schema.ts'
import { enemyPortraitsSchema, type EnemyPortraits, type QuickNotes } from '../storage/table.ts'

/**
 * The party plays with the content of the player who shares theirs. The shared
 * document lists only each part's name and hash. The parts themselves go
 * from device to device while both are connected, and the server never stores them.
 */

export interface PartRef {
  kind: 'pack' | 'portraits'
  name: string
  hash: string
}

export interface Part extends PartRef {
  /** The part as JSON text, exactly as hashed. */
  json: string
}

export interface PartyContent {
  packs: ContentPack[]
  portraits: EnemyPortraits
}

export async function hashText(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const NOTES_PACK_ID = 'personal:quick-rules'

/** The player's own rule notes as a pack. */
export function notesPack(notes: QuickNotes, createdAt: string): ContentPack {
  return contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: NOTES_PACK_ID,
    name: 'My quick rules',
    kind: 'personal',
    createdAt,
    quickRules: notes.map((n) => ({ ...n, source: { pack: NOTES_PACK_ID } })),
  })
}

export async function partsOf(packs: ContentPack[], notes: QuickNotes, portraits: EnemyPortraits): Promise<Part[]> {
  // Two devices that imported the same book differ only in the time of the import.
  const timeless = [...packs, ...(notes.length ? [notesPack(notes, '')] : [])].map((p) => ({ ...p, createdAt: '' }))
  const plain = timeless.map((p) => ({ kind: 'pack' as const, name: p.name, json: JSON.stringify(p) }))
  const pictures = Object.keys(portraits).length ? [{ kind: 'portraits' as const, name: 'Enemy portraits', json: JSON.stringify(portraits) }] : []
  return Promise.all([...plain, ...pictures].map(async (p) => ({ ...p, hash: await hashText(p.json) })))
}

/** Read parts back into content. Throws when a part does not fit this version of the app. */
export function readParts(parts: Part[]): PartyContent {
  const packs = parts.filter((p) => p.kind === 'pack').map((p) => contentPackSchema.parse(JSON.parse(p.json)))
  const pictures = parts.find((p) => p.kind === 'portraits')
  return { packs, portraits: pictures ? enemyPortraitsSchema.parse(JSON.parse(pictures.json)) : {} }
}
