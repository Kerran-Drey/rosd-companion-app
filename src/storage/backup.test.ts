import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { buildHomebrewPack } from '../content/homebrew.ts'
import { backupToJson, restoreBackup } from './backup.ts'
import { CompanionDb, listPacks, listRangers, loadState, savePack, saveRanger, saveState } from './db.ts'
import { newRanger, rangerXp } from './rangers.ts'
import { emptyCampaign } from './table.ts'

const campaign = { highestLevel: 2, currentXp: 40, scenarios: [{ title: 'First outing', xp: 40 }] }

async function filled(name: string) {
  const database = new CompanionDb(name)
  await savePack(await buildHomebrewPack(), database)
  await saveRanger({ ...newRanger('Testa'), portrait: 'data:image/png;base64,AA==' }, database)
  await saveState('campaign', campaign, database)
  await saveState('quickNotes', [{ id: 'n', section: 'Mine', title: 'Reminder', body: 'Text' }], database)
  await saveState('enemyPortraits', { abc: 'data:image/png;base64,AA==' }, database)
  return database
}

describe('full backup', () => {
  it('moves everything to an empty device unchanged', async () => {
    const from = await filled('backup-from')
    const to = new CompanionDb('backup-to')
    // The app may already have saved an empty campaign.
    await saveState('campaign', emptyCampaign(), to)
    const result = await restoreBackup(await backupToJson(from), to)
    expect(result).toEqual({ packs: 1, rangers: 1, state: ['campaign', 'quickNotes', 'enemyPortraits'], kept: 0 })
    expect(await listPacks(to)).toEqual(await listPacks(from))
    expect(await listRangers(to)).toEqual(await listRangers(from))
    for (const key of ['campaign', 'quickNotes', 'enemyPortraits'] as const) expect(await loadState(key, to)).toEqual(await loadState(key, from))
  })

  it('replaces nothing already on the device', async () => {
    const database = await filled('backup-same')
    const text = await backupToJson(database)
    const [ranger] = await listRangers(database)
    await saveRanger({ ...ranger, campaignXp: 99 }, database)
    await saveState('campaign', { ...campaign, currentXp: 90 }, database)
    expect(await restoreBackup(text, database)).toEqual({ packs: 0, rangers: 0, state: [], kept: 5 })
    expect((await listRangers(database))[0].campaignXp).toBe(99)
    expect((await loadState('campaign', database))?.currentXp).toBe(90)
  })

  it('keeps the XP of rangers restored next to another campaign log', async () => {
    const from = await filled('backup-xp-from')
    const [ranger] = await listRangers(from)
    await saveRanger({ ...ranger, otherXp: 10 }, from)
    const to = new CompanionDb('backup-xp-to')
    await saveState('campaign', { ...campaign, currentXp: 0, scenarios: [] }, to)
    await restoreBackup(await backupToJson(from), to)
    expect(rangerXp((await listRangers(to))[0], 0)).toBe(90)
  })

  it('brings the ranger order along, unless the device has its own', async () => {
    const from = await filled('backup-order-from')
    await saveState('rangerOrder', ['b', 'a'], from)
    const text = await backupToJson(from)
    const to = new CompanionDb('backup-order-to')
    await restoreBackup(text, to)
    expect(await loadState('rangerOrder', to)).toEqual(['b', 'a'])
    await saveState('rangerOrder', ['a', 'b'], to)
    await restoreBackup(text, to)
    expect(await loadState('rangerOrder', to)).toEqual(['a', 'b'])
  })

  it('rejects other files and writes nothing from a damaged backup', async () => {
    const to = new CompanionDb('backup-bad')
    await expect(restoreBackup('{"format":"rosd-companion/ranger@1"}', to)).rejects.toThrow('Not a full backup file.')
    const damaged = JSON.parse(await backupToJson(await filled('backup-damaged')))
    damaged.rangers[0].players = 'many'
    await expect(restoreBackup(JSON.stringify(damaged), to)).rejects.toThrow()
    expect(await listPacks(to)).toEqual([])
  })
})
