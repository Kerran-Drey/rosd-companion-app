import { describe, expect, it } from 'vitest'
import { buildLibrary } from './library.ts'
import { hashName } from './names.ts'
import { emptyHomebrewPack, newEntryId, removeEntry, upsertEntry } from './homebrew-edit.ts'

describe('homebrew editing', () => {
  it('adds, renames and removes entries, keeping the id', async () => {
    let pack = emptyHomebrewPack()
    const id = newEntryId('items')
    expect(id).toMatch(/^item:hb-/)
    const base = { id, name: 'Lucky Spoon', nameHash: '', baseHash: '', hooks: [], source: { pack: '' }, kind: 'basic' as const, utility: true, slotModifier: 0 }
    pack = await upsertEntry(pack, 'items', base)
    pack = await upsertEntry(pack, 'items', { ...base, name: 'Very Lucky Spoon', hooks: ['shield'] })
    expect(pack.items).toHaveLength(1)
    expect(pack.items[0]).toMatchObject({ id, name: 'Very Lucky Spoon', nameHash: await hashName('Very Lucky Spoon'), source: { pack: 'personal:homebrew' }, hooks: ['shield'] })
    expect(buildLibrary([pack]).tables.items.byId.get(id)?.name).toBe('Very Lucky Spoon')
    expect(removeEntry(pack, 'items', id).items).toEqual([])
  })

  it('rejects an entry the schema does not accept', async () => {
    const pack = emptyHomebrewPack()
    const bad = { id: newEntryId('traits'), name: '', nameHash: '', hooks: [], source: { pack: '' }, buildPoints: -1, slotModifier: 0 }
    await expect(upsertEntry(pack, 'traits', bad)).rejects.toThrow()
  })
})
