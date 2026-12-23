import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { buildHomebrewPack } from '../content/homebrew.ts'
import { CompanionDb, deletePack, listPacks, savePack } from './db.ts'

describe('pack storage', () => {
  it('saves, replaces and deletes packs', async () => {
    const database = new CompanionDb('test-db')
    const pack = await buildHomebrewPack()
    await savePack(pack, database)
    expect(await savePack(pack, database)).toEqual(pack)
    expect((await listPacks(database)).map((p) => p.id)).toEqual([pack.id])
    await deletePack(pack.id, database)
    expect(await listPacks(database)).toEqual([])
  })
})
