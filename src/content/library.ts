import { progressionFromQuickRules } from '../engine/progression-import.ts'
import { applyRulesPatch, type RulesTables } from '../engine/rules.ts'
import type { HookId } from './hooks.ts'
import { findClass, findSame } from './match.ts'
import { nameKey } from './names.ts'
import type {
  Ability,
  Companion,
  ContentPack,
  Enemy,
  Injury,
  Item,
  Limitation,
  QuickRule,
  RangerClass,
  TableName,
  Trait,
} from './schema.ts'
import { TABLES } from './schema.ts'

type EntryOf = {
  items: Item
  abilities: Ability
  traits: Trait
  limitations: Limitation
  classes: RangerClass
  injuries: Injury
  companions: Companion
  enemies: Enemy
}

export interface TableIndex<T extends { id: string; nameHash: string }> {
  all: T[]
  byId: Map<string, T>
  byHash: Map<string, T>
}

/** All loaded content packs merged into one lookup structure. */
export interface Library {
  tables: { [K in TableName]: TableIndex<EntryOf[K]> }
  rules: RulesTables | undefined
  /** Pack ids in load order. */
  packs: string[]
  /** Traits that only members of a class that has them can take. */
  classOnlyTraits: Set<string>
  /** Rules reminders from every pack, in load order (a later pack replaces the same id). */
  quickRules: QuickRule[]
  /** Ids of sheet entries that a book has under another spelling, with the book's id. */
  aliases: Map<string, string>
}

/** The player's own homebrew, and their changes to imported entries, made in the app. It is never replaced by a book. */
export const HOMEBREW_EDIT_PACK_ID = 'personal:homebrew'
/** Books in the order they build on each other. Others come after these. */
const BOOK_ORDER = ['pdf:core']

/** Built-in homebrew, then the player's sheet, then the books, then homebrew made in the app. */
function rank(pack: ContentPack): number {
  if (pack.kind === 'builtin') return 0
  if (pack.kind === 'pdf') return BOOK_ORDER.includes(pack.id) ? 2 : 3
  return pack.id === HOMEBREW_EDIT_PACK_ID ? 4 : 1
}

function indexTable<T extends { id: string; nameHash: string }>(entries: T[]): TableIndex<T> {
  const byId = new Map<string, T>()
  const byHash = new Map<string, T>()
  for (const e of entries) byId.set(e.id, e)
  // The name an entry had before the player renamed it leads to the renamed one.
  for (const e of entries) byHash.set(e.nameHash, byId.get(e.id)!)
  return { all: [...byId.values()], byId, byHash }
}

/**
 * Merge packs. A book wins over the player's sheet, whichever was imported
 * first: its entry replaces the sheet's entry of the same name (or nearly the
 * same, as sheets have typos), and its rules tables replace the sheet's.
 * Within a rank, a later pack replaces an earlier entry with the same id.
 */
export function buildLibrary(input: ContentPack[]): Library {
  const packs = input.map((pack) => ({ pack, rank: rank(pack) })).sort((a, b) => a.rank - b.rank).map((p) => p.pack)
  const aliases = new Map<string, string>()
  const tables = Object.fromEntries(TABLES.map((t) => [t, mergeTable(t, packs, aliases)])) as unknown as Library['tables']

  let rules: RulesTables | undefined
  const quickRules = new Map<string, QuickRule>()
  // As with entries, the book's version of a rule replaces the sheet's.
  const titleKey = (title: string) => nameKey(title).replace(/[^a-z0-9]/g, '')
  const bookTitles = new Set(packs.filter((p) => p.kind === 'pdf').flatMap((p) => p.quickRules ?? []).map((q) => titleKey(q.title)))
  for (const pack of packs) {
    for (const q of pack.quickRules ?? []) {
      if (rank(pack) !== 1 || !bookTitles.has(titleKey(q.title))) quickRules.set(q.id, q)
    }
    if (pack.rules) rules = pack.rules
  }
  const quick = [...quickRules.values()]
  if (rules && !rules.companionProgression?.length) {
    const companionProgression = progressionFromQuickRules(quick)
    if (companionProgression) rules = { ...rules, companionProgression }
  }
  for (const { rulesPatch } of packs) {
    if (rules && rulesPatch) rules = applyRulesPatch(rules, rulesPatch)
  }
  const classes = packs.flatMap((p) => p.classes)
  return {
    tables,
    rules,
    packs: packs.map((p) => p.id),
    classOnlyTraits: classOnlyTraits(tables, classes),
    quickRules: quick,
    aliases,
  }
}

type AnyEntry = { id: string; name: string; nameHash: string }

function mergeTable(table: TableName, packs: ContentPack[], aliases: Map<string, string>): TableIndex<AnyEntry> {
  const entries = (p: ContentPack) => p[table] as AnyEntry[]
  const index = indexTable(packs.flatMap(entries))
  const book = [...new Map(packs.filter((p) => p.kind === 'pdf').flatMap(entries).map((e) => [e.id, e])).values()]
  if (!book.length) return index
  const sheet = packs.filter((p) => rank(p) === 1).flatMap(entries)
  const sheetIds = new Set(sheet.map((e) => e.id))
  // An entry the sheet has under the book's own name is not also there under another.
  const open = book.filter((e) => !sheetIds.has(e.id))
  const bookIds = new Set(book.map((e) => e.id))
  const replaced = new Set<string>()
  for (const e of sheet) {
    const same = bookIds.has(e.id) ? undefined : table === 'classes' ? findClass(e, open) : findSame(e, open)
    // Homebrew made in the app can have the sheet's name; then it stays.
    if (!same || index.byId.get(e.id) !== e) continue
    replaced.add(e.id)
    aliases.set(e.id, same.id)
    const current = index.byId.get(same.id)!
    index.byId.set(e.id, current)
    index.byHash.set(e.nameHash, current)
  }
  return { ...index, all: index.all.filter((e) => !replaced.has(e.id)) }
}

/** Point saved ids at the entries that replaced them. */
export function followAliases<T>(value: T, aliases: Map<string, string>): T {
  if (!aliases.size) return value
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return aliases.get(v) ?? v
    if (Array.isArray(v)) {
      const next = v.map(walk)
      return next.some((x, i) => x !== v[i]) ? next : v
    }
    if (v && typeof v === 'object') {
      const next = Object.entries(v).map(([k, x]) => [k, walk(x)] as const)
      return next.some(([k, x]) => x !== (v as Record<string, unknown>)[k]) ? Object.fromEntries(next) : v
    }
    return v
  }
  return walk(value) as T
}

/**
 * A trait is class-only when its pack says so, or when a class grants it and
 * it has no build point cost (traits any ranger can buy always cost some).
 * A class that a book replaced still counts, as its traits can be left over.
 */
function classOnlyTraits(tables: Library['tables'], classes: RangerClass[]): Set<string> {
  const granted = new Set<string>()
  for (const c of classes) {
    for (const f of c.traits) {
      const t = (f.ref && tables.traits.byId.get(f.ref)) || tables.traits.byHash.get(f.nameHash)
      if (t) granted.add(t.id)
    }
  }
  const out = new Set<string>()
  for (const t of tables.traits.all) {
    if (t.classOnly ?? (granted.has(t.id) && t.buildPoints === 0)) out.add(t.id)
  }
  return out
}

export function hasHook(entry: { hooks: string[] } | undefined, hook: HookId): boolean {
  return !!entry && entry.hooks.includes(hook)
}

export function emptyLibrary(): Library {
  return buildLibrary([])
}
