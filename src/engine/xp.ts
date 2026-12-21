import type { LevelBonus, RulesTables, XpBand } from './rules.ts'

/**
 * One XP curve for the whole app. The sheet kept six copies of it, and the
 * threshold table used for party and ranger level disagreed with the cost
 * formula from level 26 on; deriving everything from the bands fixes both.
 */

function sortedBands(rules: RulesTables): XpBand[] {
  return [...rules.levelling.xpBands].sort((a, b) => a.fromLevel - b.fromLevel)
}

export function maxLevel(rules: RulesTables): number {
  const bands = sortedBands(rules)
  return bands[bands.length - 1].toLevel
}

/** Total XP needed to reach `level` from level 0. */
export function xpForLevel(level: number, rules: RulesTables): number {
  const target = Math.max(0, Math.min(Math.floor(level), maxLevel(rules)))
  let total = 0
  for (const band of sortedBands(rules)) {
    if (target < band.fromLevel) break
    const levelsInBand = Math.min(target, band.toLevel) - band.fromLevel + 1
    total += levelsInBand * band.cost
  }
  return total
}

/** XP cost of gaining `level` from the level below it. */
export function costOfLevel(level: number, rules: RulesTables): number | undefined {
  return sortedBands(rules).find((b) => level >= b.fromLevel && level <= b.toLevel)?.cost
}

/** Highest level whose total XP is covered by `xp`. */
export function levelForXp(xp: number, rules: RulesTables): number {
  let level = 0
  let total = 0
  for (const band of sortedBands(rules)) {
    for (let l = band.fromLevel; l <= band.toLevel; l++) {
      if (total + band.cost > xp) return level
      total += band.cost
      level = l
    }
  }
  return level
}

export interface XpProgress {
  xp: number
  level: number
  /** XP past the current level. */
  overflow: number
  /** XP still needed for the next level, or undefined at the cap. */
  toNextLevel: number | undefined
}

export function xpProgress(xp: number, rules: RulesTables): XpProgress {
  const level = levelForXp(xp, rules)
  const overflow = xp - xpForLevel(level, rules)
  const nextCost = costOfLevel(level + 1, rules)
  return {
    xp,
    level,
    overflow,
    toNextLevel: nextCost === undefined ? undefined : nextCost - overflow,
  }
}

/** The level-up bonus for `level` (1-based), following the rulebook rotation. */
export function bonusForLevel(level: number, rules: RulesTables): LevelBonus {
  const cycle = rules.levelling.bonusCycle
  return cycle[(Math.max(1, level) - 1) % cycle.length]
}
