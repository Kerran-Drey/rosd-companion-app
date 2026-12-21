import type { QuickRule } from '../content/schema.ts'
import type { CompanionProgressionRow } from './rules.ts'
import { STAT_KEYS, type StatKey } from './types.ts'

/**
 * Reads a companion progression table from a quick rule's rows, such as the
 * box imported from the sheet's GM tab: a points column and a reward written
 * in words. Rows that don't read as a reward are skipped.
 */
export function progressionFromRows(rows: string[][]): CompanionProgressionRow[] {
  const out: CompanionProgressionRow[] = []
  for (const [first, ...rest] of rows) {
    if (!/^\s*\d+\s*$/.test(first ?? '')) continue
    const points = Number(first)
    const text = rest.join(' ')
    const row = rewardFromText(text)
    if (points > 0 && row) out.push({ points, ...row })
  }
  return out.sort((a, b) => a.points - b.points)
}

function rewardFromText(text: string): Omit<CompanionProgressionRow, 'points'> | undefined {
  const t = text.toLowerCase()
  const amount = Number(/\+?\s*(\d+)/.exec(t.replace(/maximum[^)]*/, ''))?.[1] ?? 1)
  if (/heroic|ability|spell/.test(t)) return { reward: 'heroicAbility', amount: 1 }
  if (/fight/.test(t) && /shoot/.test(t)) return { reward: 'fightOrShoot', amount }
  if (/skill/.test(t)) {
    const max = /max(?:imum)?\D*(\d+)/.exec(t)?.[1]
    return { reward: 'skill', amount, ...(max ? { max: Number(max) } : {}) }
  }
  const stat = STAT_KEYS.find((k) => new RegExp(`\\b${k}\\b`).test(t)) as StatKey | undefined
  return stat ? { reward: stat, amount } : undefined
}

/** The progression table from the player's quick rules, if one of them holds it. */
export function progressionFromQuickRules(quickRules: QuickRule[]): CompanionProgressionRow[] | undefined {
  for (const q of quickRules) {
    if (!q.rows || !/companion/i.test(q.title) || !/progress/i.test(q.title)) continue
    const rows = progressionFromRows(q.rows)
    if (rows.length >= 2) return rows
  }
  return undefined
}
