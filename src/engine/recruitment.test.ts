import { describe, expect, it } from 'vitest'
import { testRules } from '../test/fixtures.ts'
import { computeRecruitment } from './recruitment.ts'

const base = { baseRecruitmentPoints: 80, buildPoints: 1, leadership: 3 }

describe('recruitment points', () => {
  it('uses the full row for one player, plus full Leadership', () => {
    const r = computeRecruitment({ ...base, players: 1 }, testRules)
    expect(r.totalRecruitmentPoints).toBe(80 + 20 + 3)
    expect(r.maxCompanions).toBe(5)
    expect(r.warnings).toEqual([])
  })

  it('applies the multiplier and flat change, then adds Leadership unscaled', () => {
    const r = computeRecruitment({ ...base, players: 2 }, testRules)
    expect(r.totalRecruitmentPoints).toBe((80 + 20) * 0.5 - 5 + 3)
    expect(r.maxCompanions).toBe(2)
  })

  it('uses the largest row with a warning for bigger parties', () => {
    const r = computeRecruitment({ ...base, players: 6 }, testRules)
    expect(r.row.players).toBe(3)
    expect(r.totalRecruitmentPoints).toBe((80 + 20) * 0.25 + 3)
    expect(r.maxCompanions).toBe(1)
    expect(r.warnings.map((w) => w.code)).toEqual(['players.unsupported'])
  })
})
