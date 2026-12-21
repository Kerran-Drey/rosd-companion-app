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
  for (const pack of packs) {
    for (const t of TABLES) {
      ;(merged[t] as unknown[]).push(...(pack[t] as unknown[]))
    }
    if (pack.rules) rules = pack.rules
  }
  const tables = Object.fromEntries(
    TABLES.map((t) => [t, indexTable(merged[t] as { id: string; nameHash: string }[])]),
  ) as unknown as Library['tables']
  return { tables, rules, packs: packs.map((p) => p.id) }
}

export function hasHook(entry: { hooks: string[] } | undefined, hook: HookId): boolean {
  return !!entry && entry.hooks.includes(hook)
}

export function emptyLibrary(): Library {
  return buildLibrary([])
}
