import { HOMEBREW_EDIT_PACK_ID, type Library } from './library.ts'
import { hashName, parseName } from './names.ts'
import { contentPackSchema, type ClassFeature, type ContentPack, type TableName } from './schema.ts'

/**
 * The player's own homebrew: one editable content pack kept on the device.
 * Entries get a random id when created, so renaming one keeps rangers that
 * use it intact, and the pack can be exported and shared with a group.
 *
 * It also holds the player's changes to imported entries. A changed entry keeps
 * the id of the imported one, which it then stands in for (see library.ts). The
 * import itself stays as it was, so importing it again keeps the changes, and
 * removing the changed entry brings the imported one back.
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
  if (table === 'items') Object.assign(fixed, { baseHash: await hashName(parseName(entry.name).base) })
  const list = pack[table] as Entry[]
  const next = list.some((e) => e.id === entry.id) ? list.map((e) => (e.id === entry.id ? fixed : e)) : [...list, fixed]
  return contentPackSchema.parse({ ...pack, [table]: next })
}

export function removeEntry(pack: ContentPack, table: TableName, id: string): ContentPack {
  return { ...pack, [table]: (pack[table] as Entry[]).filter((e) => e.id !== id) }
}

export interface EditableEntry<T extends TableName = TableName> {
  /** The entry as the app uses it, with the player's changes. */
  entry: ContentPack[T][number]
  /** The pack it was imported with, or undefined when the player made it. */
  from: { id: string; name: string } | undefined
  /** The player changed an imported entry. */
  changed: boolean
}

/** Every entry in use, the player's own and the imported ones, with where each came from. */
export function editableEntries<T extends TableName>(lib: Library, packs: ContentPack[], table: T): EditableEntry<T>[] {
  const has = new Map<string, ContentPack>()
  const own = new Set<string>()
  // In load order, so that the last pack with an entry is the one it is used from.
  for (const id of lib.packs) {
    const pack = packs.find((p) => p.id === id)
    for (const e of (pack?.[table] ?? []) as Entry[]) {
      if (id === HOMEBREW_EDIT_PACK_ID) own.add(e.id)
      else has.set(e.id, pack!)
    }
  }
  return (lib.tables[table].all as ContentPack[T][number][]).map((entry) => {
    const pack = has.get(entry.id)
    return { entry, from: pack && { id: pack.id, name: pack.name }, changed: !!pack && own.has(entry.id) }
  })
}

/** The entry a class feature stands for, if it is loaded. */
export function featureEntry<T extends { id: string }>(f: ClassFeature, index: { byId: Map<string, T>; byHash: Map<string, T> }): T | undefined {
  return (f.ref && index.byId.get(f.ref)) || index.byHash.get(f.nameHash)
}

/** Add or take away a class feature. The others stay as the class has them, also when their entry is not loaded. */
export function toggleFeature<T extends { id: string; name: string; nameHash: string; description?: string }>(
  features: ClassFeature[],
  id: string,
  index: { byId: Map<string, T>; byHash: Map<string, T> },
): ClassFeature[] {
  const rest = features.filter((f) => featureEntry(f, index)?.id !== id)
  if (rest.length < features.length) return rest
  const e = index.byId.get(id)
  return e ? [...features, { nameHash: e.nameHash, name: e.name, description: e.description, ref: e.id }] : features
}
