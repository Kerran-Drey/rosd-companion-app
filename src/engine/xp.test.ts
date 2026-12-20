import { describe, expect, it } from 'vitest'
import { testRules } from '../test/fixtures.ts'
import { parseRules } from './rules.ts'
import { bonusForLevel, costOfLevel, levelForXp, maxLevel, xpForLevel, xpProgress } from './xp.ts'

describe('XP curve', () => {
  it('sums band costs up to a level', () => {
    expect(xpForLevel(0, testRules)).toBe(0)
    expect(xpForLevel(3, testRules)).toBe(30)
    expect(xpForLevel(4, testRules)).toBe(50)
    expect(xpForLevel(8, testRules)).toBe(190)
  })

  it('caps at the last band', () => {
    expect(maxLevel(testRules)).toBe(8)
    expect(xpForLevel(50, testRules)).toBe(190)
    expect(levelForXp(10_000, testRules)).toBe(8)
  })

  it('finds the level for an XP total, inclusive of thresholds', () => {
    expect(levelForXp(0, testRules)).toBe(0)
    expect(levelForXp(9, testRules)).toBe(0)
    expect(levelForXp(10, testRules)).toBe(1)
    expect(levelForXp(49, testRules)).toBe(3)
    expect(levelForXp(50, testRules)).toBe(4)
  })

  it('round-trips every level, so thresholds and costs can never disagree', () => {
    for (let l = 0; l <= maxLevel(testRules); l++) {
      expect(levelForXp(xpForLevel(l, testRules), testRules)).toBe(l)
    }
  })

  it('reports overflow and XP to the next level', () => {
    expect(xpProgress(57, testRules)).toEqual({ xp: 57, level: 4, overflow: 7, toNextLevel: 13 })
    expect(xpProgress(190, testRules).toNextLevel).toBeUndefined()
    expect(costOfLevel(7, testRules)).toBe(50)
  })

  it('rotates the level bonus', () => {
    expect([1, 2, 3, 4, 5, 8, 9].map((l) => bonusForLevel(l, testRules))).toEqual([
      'skills',
      'stats',
      'recruitment',
      'heroic',
      'skills',
      'heroic',
      'skills',
    ])
  })

  it('rejects bands with gaps', () => {
    const bad = structuredClone(testRules)
    bad.levelling.xpBands = [
      { fromLevel: 1, toLevel: 3, cost: 10 },
      { fromLevel: 5, toLevel: 6, cost: 20 },
    ]
    expect(() => parseRules(bad)).toThrow(/contiguous/)
  })
})
