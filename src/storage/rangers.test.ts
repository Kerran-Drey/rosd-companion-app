import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { CompanionDb, deleteRanger, listRangers, saveRanger } from './db.ts'
import { detachXp, newCompanion, newRanger, rangerXp, settleXp, parseRangerJson, rangerToJson } from './rangers.ts'

describe('ranger storage', () => {
  it('saves, lists newest first and deletes rangers', async () => {
    const database = new CompanionDb('test-rangers')
    const a = await saveRanger(newRanger('A'), database)
    await new Promise((r) => setTimeout(r, 5))
    const b = await saveRanger(newRanger('B'), database)
    expect((await listRangers(database)).map((r) => r.id)).toEqual([b.id, a.id])
    await deleteRanger(a.id, database)
    expect((await listRangers(database)).map((r) => r.build.name)).toEqual(['B'])
  })

  it('round-trips a ranger file with a fresh id', () => {
    const r = newRanger('Kestrel', 2)
    r.companions.push(newCompanion('companion:x', 'Bran'))
    r.build.levels.push({ kind: 'stats', stat: 'fight' })
    const back = parseRangerJson(rangerToJson(r))
    expect(back.id).not.toBe(r.id)
    expect(back.build).toEqual(r.build)
    expect(back.companions).toEqual(r.companions)
  })

  it('upgrades the old combined poison-or-disease flag to diseased', () => {
    const r = newRanger('Old')
    const old = JSON.parse(rangerToJson(r))
    old.ranger.build.conditions = { poisonedOrDiseased: true, badlyWounded: false, hunger: 1 }
    const back = parseRangerJson(JSON.stringify(old))
    expect(back.build.conditions).toEqual({ poisoned: false, diseased: true, badlyWounded: false, hunger: 1 })
  })

  it('rejects other files', () => {
    expect(() => parseRangerJson('{"format":"something-else"}')).toThrow('Not a ranger file.')
  })
})

describe('ranger XP', () => {
  const at = (campaignXp: number, otherXp?: number) => ({ ...newRanger('A'), campaignXp, otherXp })

  it('follows the campaign log once settled', () => {
    const r = settleXp(at(0), 100)
    expect(r.otherXp).toBe(0)
    expect(rangerXp(r, 100)).toBe(100)
    expect(rangerXp(r, 250)).toBe(250)
    expect(rangerXp(r, 60)).toBe(60)
  })

  it('does not count XP twice that was already added to the ranger, and loses none', () => {
    expect(rangerXp(settleXp(at(100), 100), 150)).toBe(150)
    expect(rangerXp(settleXp(at(40), 100), 100)).toBe(100)
    expect(rangerXp(settleXp(at(130), 100), 150)).toBe(180)
  })

  it('settles only once and never goes below zero', () => {
    const r = at(500, -30)
    expect(settleXp(r, 100)).toBe(r)
    expect(rangerXp(r, 100)).toBe(70)
    expect(rangerXp(r, 10)).toBe(0)
  })

  it('keeps the XP when a ranger moves to another campaign log', () => {
    const file = rangerToJson(detachXp(at(0, 20), 100))
    const back = parseRangerJson(file)
    expect(rangerXp(settleXp(back, 0), 0)).toBe(120)
    expect(rangerXp(settleXp(back, 100), 100)).toBe(120)
  })
})

describe('table state', () => {
  it('saves and loads the campaign and the current scenario', async () => {
    const { loadState, saveState } = await import('./db.ts')
    const database = new CompanionDb('test-state')
    expect(await loadState('campaign', database)).toBeUndefined()
    await saveState('campaign', { highestLevel: 2, currentXp: 5, scenarios: [{ title: 'A', xp: 10, notes: 'n' }] }, database)
    expect((await loadState('campaign', database))?.scenarios[0].notes).toBe('n')
    await saveState('currentScenario', { title: 'T', notes: '', enemies: [{ enemyId: 'e', killed: 2 }], extraXp: [], addedToCampaign: false }, database)
    expect((await loadState('currentScenario', database))?.enemies).toEqual([{ enemyId: 'e', killed: 2 }])
  })
})
