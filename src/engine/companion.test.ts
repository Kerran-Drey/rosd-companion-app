import { describe, expect, it } from 'vitest'
import type { CompanionSheet } from './companion.ts'
import { companionBudget } from './companion.ts'

const sheet = (cost: number | null): CompanionSheet => ({ name: 'x', companion: undefined, stats: {}, recruitmentCost: cost, warnings: [] })

describe('companion budget', () => {
  it('subtracts recruitment costs from the total', () => {
    const b = companionBudget([sheet(20), sheet(15), sheet(null)], 50, 3)
    expect(b.spent).toBe(35)
    expect(b.remaining).toBe(15)
    expect(b.warnings).toEqual([])
  })

  it('warns when over budget or over the companion limit', () => {
    const b = companionBudget([sheet(30), sheet(30)], 50, 1)
    expect(b.remaining).toBe(-10)
    expect(b.warnings.map((w) => w.code)).toEqual(['companions.overspent', 'companions.tooMany'])
  })
})
