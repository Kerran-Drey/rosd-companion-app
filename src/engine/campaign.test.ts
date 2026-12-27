import { describe, expect, it } from 'vitest'
import type { Enemy } from '../content/schema.ts'
import { testLibrary, testRules } from '../test/fixtures.ts'
import { computeCampaign, computeEncounter, addScenarioToLog } from './campaign.ts'
import { computeCompanion } from './companion.ts'

describe('campaign', () => {
  it('starts from the imported level and adds scenario XP', () => {
    const r = computeCampaign(
      { highestLevel: 2, currentXp: 5, scenarios: [{ title: 'One', xp: 10 }, { title: 'Two', xp: 30 }] },
      testRules,
    )
    expect(r.startingXp).toBe(25)
    expect(r.runningTotals).toEqual([35, 65])
    expect(r.party).toMatchObject({ level: 4, overflow: 15 })
    expect(r.earnedXp).toBe(45)
  })

  it('levels past 20 when the rules allow it', () => {
    const rules = structuredClone(testRules)
    rules.levelling.xpBands = [{ fromLevel: 1, toLevel: 60, cost: 1 }]
    expect(computeCampaign({ highestLevel: 25, currentXp: 0, scenarios: [{ title: 'x', xp: 10 }] }, rules).party.level).toBe(35)
  })
})

describe('encounters', () => {
  it('multiplies kills by enemy XP and adds other XP', () => {
    const enemy = (id: string, xp: number | null): Enemy => ({
      id, name: id, nameHash: id, hooks: [], source: { pack: 't' },
      stats: { move: 6, fight: 1, shoot: 0, armour: 10, will: 0, health: 1 }, xp,
    })
    const enemies = new Map([['e:a', enemy('e:a', 3)], ['e:b', enemy('e:b', null)]])
    const r = computeEncounter([{ enemyId: 'e:a', killed: 4 }, { enemyId: 'e:b', killed: 2 }, { enemyId: 'e:c', killed: 1 }], 5, enemies)
    expect(r.totalXp).toBe(17)
    expect(r.lines[2].enemy).toBeUndefined()
  })
})

describe('companions', () => {
  const lib = testLibrary({
    companions: [
      {
        id: 'companion:a', name: 'a', nameHash: 'a', hooks: [], source: { pack: 't' },
        stats: { move: 6, fight: 2, shoot: null, armour: 10, will: 1, health: 10 }, recruitmentCost: 20,
      },
    ],
    injuries: [{ id: 'injury:arm', name: 'arm', nameHash: 'arm', hooks: ['crushedArm'], source: { pack: 't' } }],
  })

  it('applies injuries, disease, wounds, hunger and progression, leaving missing stats alone', () => {
    const r = computeCompanion(
      { name: 'Bob', companionId: 'companion:a', injuries: ['injury:arm'], diseased: true, badlyWounded: true, hunger: 1, progression: { health: 1 }, hardy: false },
      lib,
      testRules,
    )
    expect(r.stats).toEqual({ move: 6, fight: 0, shoot: null, armour: 10, will: 0, health: 10 + 1 - 4 - 3 })
    expect(r.recruitmentCost).toBe(20)
  })
})

describe('adding a scenario to the log', () => {
  it('fills the first row without XP and keeps its title', () => {
    const log = [{ title: 'One', xp: 10 }, { title: 'Two', xp: 0 }, { title: '', xp: 0 }]
    expect(addScenarioToLog(log, { title: 'Ignored', xp: 25, notes: 'won' })).toEqual([
      { title: 'One', xp: 10 },
      { title: 'Two', xp: 25, notes: 'won' },
      { title: '', xp: 0 },
    ])
  })

  it('keeps the colour picked for the row', () => {
    expect(addScenarioToLog([{ title: 'One', xp: 0, color: 'amber' }], { title: 'x', xp: 5 })).toEqual([{ title: 'One', xp: 5, color: 'amber' }])
  })

  it('uses a trailing blank row, or appends', () => {
    expect(addScenarioToLog([{ title: 'One', xp: 10 }, { title: '', xp: 0 }], { title: 'New', xp: 5 })).toEqual([
      { title: 'One', xp: 10 },
      { title: 'New', xp: 5 },
    ])
    expect(addScenarioToLog([{ title: 'One', xp: 10 }], { title: 'New', xp: 5 })).toEqual([
      { title: 'One', xp: 10 },
      { title: 'New', xp: 5 },
    ])
  })

  it('keeps a scenario added without XP apart from the next one', () => {
    const first = addScenarioToLog([], { title: '', xp: 0, notes: 'fled' })
    expect(addScenarioToLog(first, { title: 'Next', xp: 5, notes: 'won' })).toEqual([
      { title: '', xp: 0, notes: 'fled', played: true },
      { title: 'Next', xp: 5, notes: 'won' },
    ])
  })
})
