import { HOMEBREW_EDIT_PACK_ID } from './library.ts'
import { hashName } from './names.ts'
import { contentPackSchema, type ContentPack, type TableName } from './schema.ts'

/**
 * The player's own homebrew: one editable content pack kept on the device.
 * Entries get a random id when created, so renaming one keeps rangers that
 * use it intact, and the pack can be exported and shared with a group.
 */

export { HOMEBREW_EDIT_PACK_ID }

export const ID_PREFIX: Record<TableName, string> = {
  items: 'item',
  abilities: 'ability',
  traits: 'trait',
  limitations: 'limitation',
  classes: 'class',
  injuries: 'injury',
  companions: 'companion',
  enemies: 'enemy',
}

export function emptyHomebrewPack(now = new Date()): ContentPack {
  return contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: HOMEBREW_EDIT_PACK_ID,
    name: 'My homebrew',
    kind: 'personal',
    createdAt: now.toISOString(),
  })
}

export function newEntryId(table: TableName): string {
  const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `${ID_PREFIX[table]}:hb-${rand}`
}

type Entry = ContentPack[TableName][number]

/**
 * Add or replace an entry (matched by id), refreshing its name hash, and
 * validate the whole pack. Throws with the validation message when a field is wrong.
 */
export async function upsertEntry<T extends TableName>(pack: ContentPack, table: T, entry: ContentPack[T][number]): Promise<ContentPack> {
  const nameHash = await hashName(entry.name)
  const fixed = { ...entry, nameHash, source: { pack: pack.id } } as Entry
  if (table === 'items') Object.assign(fixed, { baseHash: nameHash })
  const list = pack[table] as Entry[]
  const next = list.some((e) => e.id === entry.id) ? list.map((e) => (e.id === entry.id ? fixed : e)) : [...list, fixed]
  return contentPackSchema.parse({ ...pack, [table]: next })
}

export function removeEntry(pack: ContentPack, table: TableName, id: string): ContentPack {
  return { ...pack, [table]: (pack[table] as Entry[]).filter((e) => e.id !== id) }
}
