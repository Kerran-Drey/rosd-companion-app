import type { RulesTables } from '../engine/rules.ts'
import type { HookId } from './hooks.ts'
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
import { progressionFromQuickRules } from '../engine/progression-import.ts'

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
}

function indexTable<T extends { id: string; nameHash: string }>(entries: T[]): TableIndex<T> {
  const byId = new Map<string, T>()
  const byHash = new Map<string, T>()
  for (const e of entries) {
    byId.set(e.id, e)
    byHash.set(e.nameHash, e)
  }
  return { all: [...byId.values()], byId, byHash }
}

/**
 * Merge packs in order. A later pack replaces an earlier entry with the same
 * id, and the last pack that has rules tables provides them.
 */
export function buildLibrary(packs: ContentPack[]): Library {
  const merged = Object.fromEntries(TABLES.map((t) => [t, [] as unknown[]])) as {
    [K in TableName]: EntryOf[K][]
  }
  let rules: RulesTables | undefined
  const quickRules = new Map<string, QuickRule>()
  for (const pack of packs) {
    for (const q of pack.quickRules ?? []) quickRules.set(q.id, q)
    for (const t of TABLES) {
      ;(merged[t] as unknown[]).push(...(pack[t] as unknown[]))
    }
    if (pack.rules) rules = pack.rules
  }
  const tables = Object.fromEntries(
    TABLES.map((t) => [t, indexTable(merged[t] as { id: string; nameHash: string }[])]),
  ) as unknown as Library['tables']
  const quick = [...quickRules.values()]
  if (rules && !rules.companionProgression?.length) {
    const companionProgression = progressionFromQuickRules(quick)
    if (companionProgression) rules = { ...rules, companionProgression }
  }
  return { tables, rules, packs: packs.map((p) => p.id), classOnlyTraits: classOnlyTraits(tables), quickRules: quick }
}

/**
 * A trait is class-only when its pack says so, or when a class grants it and
 * it has no build point cost (traits any ranger can buy always cost some).
 */
function classOnlyTraits(tables: Library['tables']): Set<string> {
  const granted = new Set<string>()
  for (const c of tables.classes.all) {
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
