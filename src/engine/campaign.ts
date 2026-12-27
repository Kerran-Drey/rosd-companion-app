import type { Enemy } from '../content/schema.ts'
import type { RulesTables } from './rules.ts'
import { xpForLevel, xpProgress, type XpProgress } from './xp.ts'

export interface Scenario {
  title: string
  xp: number
  notes?: string
  /** Added from the scenario page without XP, so the row isn't waiting to be filled in. */
  played?: true
  /** The colour the player gave its row. */
  color?: string
}

export interface CampaignInput {
  /** Level of the highest-level ranger when the campaign was imported. */
  highestLevel: number
  /** Party XP past that level when imported. */
  currentXp: number
  scenarios: Scenario[]
}

export interface CampaignResult {
  startingXp: number
  /** Running party XP after each scenario. */
  runningTotals: number[]
  party: XpProgress
  /** XP earned since import, which every ranger gains. */
  earnedXp: number
}

/** XP the campaign gave since tracking started, which every ranger gains. */
export function earnedXp({ currentXp, scenarios }: Pick<CampaignInput, 'currentXp' | 'scenarios'>): number {
  return scenarios.reduce((a, s) => a + s.xp, currentXp)
}

/** The GM tab: party XP and level from the imported level and the scenario log. */
export function computeCampaign(input: CampaignInput, rules: RulesTables): CampaignResult {
  const startingXp = xpForLevel(input.highestLevel, rules) + input.currentXp
  const runningTotals: number[] = []
  let total = startingXp
  for (const s of input.scenarios) {
    total += s.xp
    runningTotals.push(total)
  }
  return {
    startingXp,
    runningTotals,
    party: xpProgress(total, rules),
    earnedXp: earnedXp(input),
  }
}

export interface EncounterLine {
  enemyId: string
  killed: number
}

export interface EncounterResult {
  lines: { enemy: Enemy | undefined; killed: number; xp: number }[]
  otherXp: number
  totalXp: number
}

/** The encounter tracker: kills times each enemy's XP, plus any other XP. */
export function computeEncounter(
  lines: EncounterLine[],
  otherXp: number,
  enemies: Map<string, Enemy>,
): EncounterResult {
  const out = lines.map((l) => {
    const enemy = enemies.get(l.enemyId)
    return { enemy, killed: l.killed, xp: (enemy?.xp ?? 0) * l.killed }
  })
  const totalXp = out.reduce((a, l) => a + l.xp, 0) + otherXp
  return { lines: out, otherXp, totalXp }
}

const isEmptyScenario = (s: Scenario) => !s.xp && !s.title.trim() && !s.notes?.trim()

/**
 * Put a finished scenario's XP into the log: into the first row whose XP is
 * still empty (keeping a title or notes typed there), or a new row at the end.
 * A scenario that was added without XP keeps its row to itself.
 * Trailing blank rows stay blank.
 */
export function addScenarioToLog(log: Scenario[], entry: Scenario): Scenario[] {
  const lastFilled = log.reduce((last, s, i) => (isEmptyScenario(s) ? last : i), -1)
  const i = log.findIndex((s, n) => !s.xp && n <= lastFilled + 1 && !s.played)
  const played = entry.xp ? {} : { played: true as const }
  const out = log.map((s) => ({ ...s }))
  if (i === -1) {
    out.splice(lastFilled + 1, 0, { ...entry, ...played })
    return out
  }
  const row = out[i]
  out[i] = {
    title: row.title.trim() ? row.title : entry.title,
    xp: entry.xp,
    notes: [row.notes?.trim(), entry.notes?.trim()].filter(Boolean).join('\n') || undefined,
    ...played,
    ...(row.color && { color: row.color }),
  }
  return out
}
