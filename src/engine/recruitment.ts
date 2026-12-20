import type { PlayerCountRow, RulesTables } from './rules.ts'
import type { Warning } from './types.ts'

export interface RecruitmentInput {
  players: number
  /** Base RP: the starting value plus RP gained from levelling. */
  baseRecruitmentPoints: number
  /** Build points spent on extra RP at creation. */
  buildPoints: number
  /** The ranger's full Leadership skill. */
  leadership: number
}

export interface RecruitmentResult {
  totalRecruitmentPoints: number
  maxCompanions: number
  /** The player-count row the totals came from. */
  row: PlayerCountRow
  warnings: Warning[]
}

/**
 * Total RP, following the rulebook: base RP plus RP bought with build points,
 * scaled by the player count, plus the ranger's full Leadership skill.
 *
 * Parties larger than the biggest row in the table use that row, with a
 * warning that the original game does not support them. (The sheet gave
 * them 0 RP and added only the Leadership points bought at creation.)
 */
export function computeRecruitment(input: RecruitmentInput, rules: RulesTables): RecruitmentResult {
  const rows = [...rules.recruitment.byPlayers].sort((a, b) => a.players - b.players)
  const largest = rows[rows.length - 1]
  const players = Math.max(1, Math.floor(input.players))
  const warnings: Warning[] = []
  let row = rows.find((r) => r.players === players)
  if (!row) {
    if (players > largest.players) {
      row = largest
      warnings.push({
        code: 'players.unsupported',
        message: `The original game supports up to ${largest.players} players. Using the ${largest.players}-player row for ${players} players.`,
      })
    } else {
      row = rows.find((r) => r.players > players) ?? largest
      warnings.push({
        code: 'players.missingRow',
        message: `The rules tables have no row for ${players} players. Using the ${row.players}-player row.`,
      })
    }
  }
  const perBp = rules.creation.recruitmentPointsPerBuildPoint
  const scaled = (input.baseRecruitmentPoints + input.buildPoints * perBp) * row.multiplier + row.flat
  return {
    totalRecruitmentPoints: round2(scaled + input.leadership),
    maxCompanions: row.maxCompanions,
    row,
    warnings,
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
