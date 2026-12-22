import type { Library } from '../content/library.ts'
import { findClass, findSame } from '../content/match.ts'
import { TABLES, type ContentPack, type TableName } from '../content/schema.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS, type StatKey } from '../engine/types.ts'

/** What the player decides on the review screen before a book is saved. */
export interface ReviewEdits {
  leaveOut: Set<string>
  stats: Map<string, Partial<Record<StatKey, number | null>>>
}

export function applyReview(pack: ContentPack, edits: ReviewEdits): ContentPack {
  const withStats = <T extends { id: string; stats: Record<StatKey, number | null> }>(entries: T[]): T[] =>
    entries.map((e) => (edits.stats.has(e.id) ? { ...e, stats: { ...e.stats, ...edits.stats.get(e.id) } } : e))
  const filled = { ...pack, companions: withStats(pack.companions), enemies: withStats(pack.enemies) }
  return {
    ...filled,
    ...Object.fromEntries(TABLES.map((t) => [t, (filled[t] as { id: string }[]).filter((e) => !edits.leaveOut.has(e.id))])),
  }
}

export interface Difference {
  table: TableName | 'rules'
  name: string
  /** Such as "Health 14, now 10". */
  changes: string[]
}

type AnyEntry = ContentPack[TableName][number]

/** Numbers that the book changes in entries the player already had. Descriptions always change, so they are not listed. */
export function compareWithLibrary(pack: ContentPack, library: Library): Difference[] {
  const out: Difference[] = []
  for (const t of TABLES) {
    // Read the raw entry of the same id first: ids are equal when the names are.
    const old = library.tables[t].all as AnyEntry[]
    for (const e of pack[t] as AnyEntry[]) {
      const before = t === 'classes' ? old.find((o) => findClass(o, [e])) : findSame(e, old)
      if (!before) continue
      const changes = numbers(before).flatMap(([label, a], i) => {
        const b = numbers(e)[i][1]
        return a === b ? [] : [`${label} ${a ?? 'not set'}, now ${b ?? 'not set'}`]
      })
      if (changes.length) out.push({ table: t, name: e.name, changes })
    }
  }
  const before = library.rules
  const after = pack.rules
  if (before && after) {
    const changes: string[] = []
    const points = (r: typeof before) => r.companionProgression?.map((p) => p.points).join(', ')
    if (points(before) !== points(after)) {
      changes.push(`companion progression at ${points(before) ?? 'no'} points, now at ${points(after) ?? 'no'} points`)
    }
    if (JSON.stringify(before.levelling) !== JSON.stringify(after.levelling)) changes.push('levels and experience')
    if (JSON.stringify(before.recruitment) !== JSON.stringify(after.recruitment)) changes.push('recruitment by number of players')
    if (JSON.stringify(before.creation) !== JSON.stringify(after.creation)) changes.push('build points at creation')
    if (changes.length) out.push({ table: 'rules', name: 'Rules tables', changes })
  }
  return out
}

function numbers(e: AnyEntry): [string, number | null | undefined][] {
  const out: [string, number | null | undefined][] = []
  const x = e as {
    stats?: Partial<Record<StatKey, number | null>>
    skills?: Partial<Record<(typeof SKILL_KEYS)[number], number>>
    buildPoints?: number
    recruitmentCost?: number
    refund?: number
    xp?: number | null
    slotModifier?: number
    maxUses?: number
  }
  for (const k of STAT_KEYS) out.push([STAT_LABELS[k], x.stats?.[k]])
  for (const k of SKILL_KEYS) out.push([SKILL_LABELS[k], 'skills' in x ? (x.skills?.[k] ?? 0) : undefined])
  out.push(
    ['build points', x.buildPoints],
    ['refund', x.refund],
    ['recruitment cost', x.recruitmentCost],
    ['experience', x.xp],
    ['item slots', x.slotModifier ?? undefined],
    ['uses', x.maxUses],
  )
  return out
}
