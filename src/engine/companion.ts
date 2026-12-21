import type { Library } from '../content/library.ts'
import type { Companion } from '../content/schema.ts'
import { POISON_NOTE } from './ranger.ts'
import type { RulesTables } from './rules.ts'
import type { Stats, Warning } from './types.ts'

export interface CompanionState {
  /** Player's name for this companion. */
  name: string
  companionId: string
  injuries: string[]
  diseased: boolean
  /** One action per activation; see POISON_NOTE. */
  poisoned?: boolean
  badlyWounded: boolean
  /** Hunger level shared with the ranger. */
  hunger: number
  /** Stat increases from companion progression. */
  progression: Partial<Stats>
  hardy: boolean
}

export interface CompanionSheet {
  name: string
  companion: Companion | undefined
  stats: Partial<Record<keyof Stats, number | null>>
  recruitmentCost: number | null
  warnings: Warning[]
}

/**
 * A companion's stat line with injuries and conditions applied. The sheet
 * had one companion per ranger; the app keeps a list, so this runs per
 * companion.
 */
export function computeCompanion(state: CompanionState, lib: Library, rules: RulesTables): CompanionSheet {
  const warnings: Warning[] = []
  const companion = lib.tables.companions.byId.get(state.companionId)
  if (!companion) {
    warnings.push({ code: 'content.missing', message: `Unknown companion "${state.companionId}".` })
    return { name: state.name, companion, stats: {}, recruitmentCost: null, warnings }
  }
  const stats: Partial<Record<keyof Stats, number | null>> = { ...companion.stats }
  const add = (k: keyof Stats, v: number) => {
    const cur = stats[k]
    if (typeof cur === 'number') stats[k] = cur + v
  }
  for (const [k, v] of Object.entries(state.progression)) add(k as keyof Stats, v ?? 0)
  for (const id of state.injuries) {
    const injury = lib.tables.injuries.byId.get(id)
    for (const hook of injury?.hooks ?? []) {
      for (const [k, v] of Object.entries(rules.injuryEffects[hook] ?? {})) add(k as keyof Stats, v ?? 0)
    }
  }
  if (state.poisoned) {
    for (const [k, v] of Object.entries(rules.conditions.poisoned ?? {})) add(k as keyof Stats, v ?? 0)
    warnings.push({ code: 'condition.poisoned', message: POISON_NOTE })
  }
  if (state.diseased) {
    for (const [k, v] of Object.entries(rules.conditions.companionDiseased)) add(k as keyof Stats, v ?? 0)
  }
  if (state.badlyWounded) {
    for (const [k, v] of Object.entries(rules.conditions.badlyWounded)) add(k as keyof Stats, v ?? 0)
  }
  if (state.hunger > 0) {
    const per = state.hardy ? rules.conditions.hungerHealthPerLevelHardy : rules.conditions.hungerHealthPerLevel
    add('health', -state.hunger * per)
  }
  return { name: state.name, companion, stats, recruitmentCost: companion.recruitmentCost, warnings }
}

export interface CompanionBudget {
  spent: number
  remaining: number
  count: number
  warnings: Warning[]
}

/** Recruitment points spent on companions against the ranger's total and limit. */
export function companionBudget(
  companions: CompanionSheet[],
  totalRecruitmentPoints: number,
  maxCompanions: number,
): CompanionBudget {
  const spent = companions.reduce((s, c) => s + (c.recruitmentCost ?? 0), 0)
  const remaining = Math.round((totalRecruitmentPoints - spent) * 100) / 100
  const warnings: Warning[] = []
  if (remaining < 0) {
    warnings.push({ code: 'companions.overspent', message: `Companions cost ${-remaining} RP more than the ranger has.` })
  }
  if (companions.length > maxCompanions) {
    warnings.push({
      code: 'companions.tooMany',
      message: `${companions.length} companions, but this party size allows ${maxCompanions}.`,
    })
  }
  return { spent, remaining, count: companions.length, warnings }
}
