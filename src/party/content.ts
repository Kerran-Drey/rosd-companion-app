import { emptyHomebrewPack, featureEntry, HOMEBREW_EDIT_PACK_ID, ID_PREFIX, removeEntry } from '../content/homebrew-edit.ts'
import { buildLibrary, type Library } from '../content/library.ts'
import { findSame } from '../content/match.ts'
import { ENTRY_SCHEMAS, TABLES, type ClassFeature, type ContentPack, type TableName } from '../content/schema.ts'
import { same } from './doc.ts'
import { diffText, patchText, type TextPatch } from './patch.ts'

/**
 * What a party shares of its content. Every player imports their own books,
 * and nothing of an import is ever sent. The party holds:
 * - homebrew: entries the players made, in full;
 * - changes to imported entries: only the fields a player changed. Each device
 *   applies them to its own copy of the entry. A changed text goes as a patch
 *   that leaves out the original words (see patch.ts);
 * - labels: names of the imported entries the party's sheets refer to, so that a
 *   player without the book can be told what is missing.
 */

export type Entry = ContentPack[TableName][number]

export type Change =
  | { value: unknown }
  | { gone: true }
  | { text: TextPatch }
  /** A class's list of traits, limitations or abilities, without their descriptions. */
  | { features: ClassFeature[] }

/** Keyed by entry id and field, such as `enemy:1234|stats.health`. */
export type Changes = Record<string, Change>
export type Homebrew = Record<string, unknown>

export interface Label {
  name: string
  /** Where the entry comes from, in words. */
  book: string
}

/** What a device adds to a party of what its player made. */
export interface Shared {
  homebrew: Homebrew
  changes: Changes
}

/** Marks a stand-in for an entry that is not on this device. */
export const MISSING = 'missing'

const TEXTS = new Set(['description', 'notes', 'traitsAndSkills', 'gear', 'spells'])
const FEATURES: Record<string, TableName> = { traits: 'traits', limitations: 'limitations', innate: 'abilities' }

const REF = new RegExp(`^(${Object.values(ID_PREFIX).join('|')}):`)
const tableOf = (id: string) => TABLES.find((t) => id.startsWith(`${ID_PREFIX[t]}:`))
/** Entries made in the app have a random id. Every other id comes from an import. */
export const isOwn = (id: string) => id.includes(':hb-')
const cut = (key: string): [id: string, field: string] => {
  const at = key.lastIndexOf('|')
  return [key.slice(0, at), key.slice(at + 1)]
}

const find = (lib: Library, id: string): Entry | undefined => {
  const table = tableOf(id)
  return table && lib.tables[table].byId.get(id)
}

/** The library of this device's imports alone, without what the player made or changed. */
export function importsOnly(builtin: ContentPack[], packs: ContentPack[]): Library {
  return buildLibrary([...builtin, ...packs.filter((p) => p.id !== HOMEBREW_EDIT_PACK_ID)])
}

// --- Fields ------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** An entry's fields by path. Where it came from is not one of them. */
function fields(entry: object): Map<string, unknown> {
  const out = new Map<string, unknown>()
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'id' || k === 'source' || v === undefined) continue
    if (isObject(v)) {
      for (const [k2, v2] of Object.entries(v)) if (v2 !== undefined) out.set(`${k}.${k2}`, v2)
    } else out.set(k, v)
  }
  return out
}

function setField(entry: object, field: string, value: unknown): void {
  const [k, k2] = field.split('.')
  const target = entry as Record<string, unknown>
  if (k2 !== undefined) target[k] = { ...(target[k] as object), [k2]: value }
  else target[k] = value
}

const bare = (features: ClassFeature[]): ClassFeature[] => features.map(({ nameHash, name, ref }) => ({ nameHash, name, ...(ref && { ref }) }))
const comparable = (field: string, v: unknown) => (FEATURES[field] && Array.isArray(v) ? bare(v as ClassFeature[]) : v)

function changedFields(a: object, b: object): string[] {
  const [x, y] = [fields(a), fields(b)]
  return [...new Set([...x.keys(), ...y.keys()])].filter((f) => !same(comparable(f, x.get(f)), comparable(f, y.get(f))))
}

function changeTo(field: string, original: unknown, value: unknown): Change {
  if (value === undefined) return { gone: true }
  if (TEXTS.has(field) && typeof value === 'string') return { text: diffText(String(original ?? ''), value) }
  if (FEATURES[field]) return { features: bare(value as ClassFeature[]) }
  return { value }
}

/**
 * What a player did to an entry, carried over to the entry as it is now, so that
 * saving a form does not undo what someone else changed while it was open.
 */
export function carryOver<T extends object>(now: T, opened: T, edited: T): T {
  const out = structuredClone(now)
  const next = fields(edited)
  for (const f of changedFields(opened, edited)) setField(out, f, next.get(f))
  return out
}

// --- What this device sends --------------------------------------------------

/** An own entry without descriptions copied from the books. */
function ownEntry(entry: Entry): Entry {
  const out = { ...entry, source: { pack: HOMEBREW_EDIT_PACK_ID } } as Record<string, unknown>
  for (const f of Object.keys(FEATURES)) if (Array.isArray(out[f])) out[f] = bare(out[f] as ClassFeature[])
  return out as Entry
}

/** The homebrew pack of this device in the form a party shares. */
export function sharedFrom(pack: ContentPack | undefined, imports: Library): Shared {
  const out: Shared = { homebrew: {}, changes: {} }
  for (const t of TABLES) {
    for (const entry of pack?.[t] ?? []) {
      const original = find(imports, entry.id)
      if (isOwn(entry.id)) out.homebrew[entry.id] = ownEntry(entry)
      else if (original) {
        const next = fields(entry)
        const was = fields(original)
        for (const f of changedFields(original, entry)) out.changes[`${entry.id}|${f}`] = changeTo(f, was.get(f), next.get(f))
      }
    }
  }
  return out
}

/** The part of `shared` that the given records use, such as the homebrew on a ranger's sheet. */
export function usedBy(shared: Shared, records: unknown): Shared {
  const homebrew: Homebrew = {}
  let refs = references(records)
  while (refs.size) {
    const found = [...refs].filter((id) => shared.homebrew[id] && !homebrew[id])
    for (const id of found) homebrew[id] = shared.homebrew[id]
    refs = references(found.map((id) => homebrew[id]))
  }
  return { homebrew, changes: {} }
}

export interface HomebrewEdit {
  /** Entries with how they were before, or undefined when new. */
  put: { id: string; base: Entry | undefined; next: Entry }[]
  remove: string[]
  changes: Changes
  /** Keys of changes that no longer hold. */
  undo: string[]
  /** Changed entries of an import that this device does not have. They can't be shared. */
  skipped: number
}

/** The difference between the party's homebrew pack as this player saw it and as they saved it. */
export function diffHomebrew(content: PartyContent, next: ContentPack): HomebrewEdit {
  const out: HomebrewEdit = { put: [], remove: [], changes: {}, undo: [], skipped: 0 }
  // The same entry can have changes under another player's id for it.
  const keys = (id: string, field?: string) => (content.changeKeys.get(id) ?? []).filter((k) => !field || cut(k)[1] === field)
  for (const t of TABLES) {
    const before = new Map((content.pack[t] as Entry[]).map((e) => [e.id, e]))
    const after = new Map((next[t] as Entry[]).map((e) => [e.id, e]))
    for (const id of before.keys()) {
      if (after.has(id)) continue
      if (isOwn(id)) out.remove.push(id)
      else out.undo.push(...keys(id))
    }
    for (const [id, entry] of after) {
      const was = before.get(id)
      if (isOwn(id)) {
        if (!was || changedFields(was, entry).length) out.put.push({ id, base: was && ownEntry(was), next: ownEntry(entry) })
        continue
      }
      const original = find(content.imports, id)
      if (!original) {
        out.skipped++
        continue
      }
      const [orig, now] = [fields(original), fields(entry)]
      for (const f of changedFields(was ?? original, entry)) {
        out.undo.push(...keys(original.id, f))
        if (!same(comparable(f, orig.get(f)), comparable(f, now.get(f)))) out.changes[`${original.id}|${f}`] = changeTo(f, orig.get(f), now.get(f))
      }
    }
  }
  return out
}

/** A homebrew file added to a pack. The file's entries win. */
export function addToPack(pack: ContentPack, file: ContentPack): ContentPack {
  const out = { ...pack } as Record<TableName, Entry[]> & ContentPack
  for (const t of TABLES) {
    const added = new Set(file[t].map((e) => e.id))
    Object.assign(out, { [t]: [...(pack[t] as Entry[]).filter((e) => !added.has(e.id)), ...file[t]] })
  }
  return out
}

// --- What this device makes of it --------------------------------------------

/** Every id of a content entry in some records. */
export function references(records: unknown): Set<string> {
  const out = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      if (REF.test(v)) out.add(v)
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(records)
  return out
}

export interface PartyContent {
  /** This device's imports with the party's homebrew and changes. */
  library: Library
  /** This device's imports alone. */
  imports: Library
  /** The party's homebrew and changed entries, in the form of the player's own homebrew pack. */
  pack: ContentPack
  /** Keys of the party's changes by the id the entry has here. */
  changeKeys: Map<string, string[]>
  /** Entries that the party uses and this device does not have. */
  missing: { id: string; label: Label | undefined }[]
  /** Names of entries with a changed text that was made for another edition of it. */
  unfit: string[]
}

export function partyContent(input: {
  builtin: ContentPack[]
  packs: ContentPack[]
  homebrew: Homebrew
  changes: Changes
  labels: Record<string, Label>
  /** Ids in the party's sheets and scenario. */
  refs: Iterable<string>
}): PartyContent {
  const { builtin, homebrew, changes, labels } = input
  const packs = input.packs.filter((p) => p.id !== HOMEBREW_EDIT_PACK_ID)
  const imports = importsOnly(builtin, packs)
  const pack = emptyHomebrewPack(new Date(0))
  const put = (id: string, entry: unknown) => {
    const table = tableOf(id)
    // An entry that a newer app made in a way this one cannot read is left out.
    const read = table && ENTRY_SCHEMAS[table].safeParse(entry)
    if (read?.success) (pack[table!] as Entry[]).push(read.data as Entry)
  }
  for (const [id, entry] of Object.entries(homebrew)) put(id, entry)

  // Descriptions of class features come from this device.
  const known = buildLibrary([...builtin, ...packs, pack])
  const describe = (features: ClassFeature[], field: string, has: ClassFeature[] = []): ClassFeature[] =>
    features.map((f) => {
      const old = has.find((h) => h.nameHash === f.nameHash)
      const entry = featureEntry<Entry>(f, known.tables[FEATURES[field]] as never)
      const description = old?.description ?? entry?.description
      return { ...f, ...(description !== undefined && { description }) }
    })
  for (const c of pack.classes) for (const f of ['traits', 'limitations', 'innate'] as const) c[f] = describe(c[f], f)

  // The same entry can have another id where it was imported from another file.
  const aliases = new Map<string, string>()
  const missing = new Map<string, Label | undefined>()
  const here = (id: string): Entry | undefined => {
    const entry = find(imports, id)
    if (entry || isOwn(id)) return entry
    const table = tableOf(id)
    const label = labels[id]
    const match = table && label && findSame<Entry>({ id, name: label.name }, imports.tables[table].all as Entry[])
    if (match) aliases.set(id, match.id)
    return match || undefined
  }

  const unfit = new Set<string>()
  const changeKeys = new Map<string, string[]>()
  const changed = new Map<string, Entry>()
  for (const key of Object.keys(changes).sort()) {
    const [id, field] = cut(key)
    const original = here(id)
    if (!original) {
      missing.set(id, labels[id])
      continue
    }
    changeKeys.set(original.id, [...(changeKeys.get(original.id) ?? []), key])
    const entry = changed.get(original.id) ?? { ...structuredClone(original), source: { pack: HOMEBREW_EDIT_PACK_ID } }
    changed.set(original.id, entry)
    const c = changes[key]
    if ('gone' in c) setField(entry, field, undefined)
    else if ('features' in c) setField(entry, field, describe(c.features, field, fields(original).get(field) as ClassFeature[]))
    else if ('text' in c) {
      const text = patchText(String(fields(original).get(field) ?? ''), c.text)
      if (text === undefined) unfit.add(original.name)
      else setField(entry, field, text)
    } else setField(entry, field, c.value)
  }
  for (const [id, entry] of changed) put(id, entry)

  const library = buildLibrary([...builtin, ...packs, pack])
  for (const id of input.refs) if (!find(library, id) && !here(id)) missing.set(id, labels[id])
  // Name what is missing on the sheets, instead of only saying that it is unknown.
  for (const [id, label] of missing) {
    const table = tableOf(id)
    const stand = table && label && standIn(table, id, label)
    if (stand) (library.tables[table].byId as Map<string, Entry>).set(id, stand)
  }
  return {
    library: { ...library, aliases: new Map([...library.aliases, ...aliases]) },
    imports,
    pack,
    changeKeys,
    missing: [...missing].map(([id, label]) => ({ id, label })),
    unfit: [...unfit],
  }
}

/** An entry with only a name. A class has too many numbers to stand in for. */
function standIn(table: TableName, id: string, { name, book }: Label): Entry | undefined {
  const hint = `Not on this device. It comes from ${book}.`
  const base = { id, name, nameHash: '', description: hint, hooks: [], source: { pack: MISSING } }
  const stats = { move: null, fight: null, shoot: null, armour: null, will: null, health: null }
  switch (table) {
    case 'items':
      return { ...base, baseHash: '', kind: 'basic', utility: false, slotModifier: 0 }
    case 'abilities':
      return { ...base, isSpell: false, classOnly: false, rare: false }
    case 'traits':
      return { ...base, buildPoints: 0, slotModifier: 0 }
    case 'limitations':
      return { ...base, severity: 'minor', refund: 0 }
    case 'injuries':
      return base
    case 'companions':
      return { ...base, stats, recruitmentCost: null }
    case 'enemies':
      return { ...base, stats, notes: hint, xp: null }
    case 'classes':
      return undefined
  }
}

/** Names for the imported entries among `ids` that nobody has named yet. */
export function newLabels(ids: Iterable<string>, labels: Record<string, Label>, imports: Library, packs: ContentPack[]): Record<string, Label> {
  const out: Record<string, Label> = {}
  for (const id of ids) {
    if (labels[id] || isOwn(id)) continue
    const entry = find(imports, id)
    const pack = entry && packs.findLast((p) => p.id !== HOMEBREW_EDIT_PACK_ID && (p[tableOf(id)!] as Entry[]).some((e) => e.id === entry.id))
    // Everyone has the app's built-in entries.
    if (entry && pack) out[id] = { name: entry.name, book: pack.kind === 'pdf' || !pack.id.startsWith('personal:database') ? pack.name : 'a sheet' }
  }
  return out
}

/**
 * The homebrew pack to keep on this device after leaving. The device that started
 * the party gets the party's homebrew back as it is now. A guest keeps their own
 * and gets the homebrew that the players made, as their rangers may use it.
 */
export function packAfterLeaving(local: ContentPack | undefined, content: PartyContent, started: boolean): ContentPack {
  const own = local ?? emptyHomebrewPack()
  if (!started) {
    let made = content.pack
    for (const t of TABLES) for (const e of content.pack[t]) if (!isOwn(e.id)) made = removeEntry(made, t, e.id)
    return addToPack(own, made)
  }
  let left = own
  // What could not be shared is still only here.
  for (const t of TABLES) for (const e of own[t]) if (isOwn(e.id) || find(content.imports, e.id)) left = removeEntry(left, t, e.id)
  return addToPack(left, content.pack)
}
