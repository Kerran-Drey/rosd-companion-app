import { describe, expect, it } from 'vitest'
import { buildLibrary } from './library.ts'
import { hashName } from './names.ts'
import { testPack } from '../test/fixtures.ts'
import { editableEntries, emptyHomebrewPack, newEntryId, removeEntry, toggleFeature, upsertEntry } from './homebrew-edit.ts'
import type { ContentPack, Item } from './schema.ts'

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

const importedItem = async (name: string, baseName = name): Promise<Item> => {
  const nameHash = await hashName(name)
  return {
    id: `item:${nameHash}`, name, nameHash, baseHash: await hashName(baseName), description: 'as imported', hooks: ['shield'], source: { pack: 'x' },
    kind: 'magicWeapon', utility: false, slotModifier: 0,
  }
}
const imported = (id: string, kind: ContentPack['kind'], items: Item[]): ContentPack => ({ ...testPack({ items }), id, name: id, kind })

describe('changing imported entries', () => {
  it('lists own and imported entries, and a change stands in for the import until it is undone', async () => {
    const spear = await importedItem('Moon Spear, Bright', 'Moon Spear')
    for (const kind of ['personal', 'pdf'] as const) {
      const file = imported('friend', kind, [spear])
      let mine = emptyHomebrewPack()
      const list = () => editableEntries(buildLibrary([mine, file]), [mine, file], 'items').map(({ entry, from, changed }) => [entry.name, entry.description, from?.id, changed])
      expect(list()).toEqual([['Moon Spear, Bright', 'as imported', 'friend', false]])

      mine = await upsertEntry(mine, 'items', { ...spear, description: 'weaker' })
      expect(list()).toEqual([['Moon Spear, Bright', 'weaker', 'friend', true]])
      expect(mine.items[0]).toMatchObject({ id: spear.id, baseHash: spear.baseHash, hooks: ['shield'], source: { pack: 'personal:homebrew' } })
      expect(file.items[0].description).toBe('as imported')

      mine = removeEntry(mine, 'items', spear.id)
      expect(list()).toEqual([['Moon Spear, Bright', 'as imported', 'friend', false]])
    }
  })

  it('finds a renamed entry under its imported name too', async () => {
    const spear = await importedItem('Moon Spear')
    const mine = await upsertEntry(emptyHomebrewPack(), 'items', { ...spear, name: 'Sun Spear' })
    const { items } = buildLibrary([imported('friend', 'personal', [spear]), mine]).tables
    expect(items.all.map((i) => i.name)).toEqual(['Sun Spear'])
    expect(items.byHash.get(spear.nameHash)?.name).toBe('Sun Spear')
    expect(items.byHash.get(await hashName('Sun Spear'))?.name).toBe('Sun Spear')
  })

  it('keeps the other features of an imported class when one is added or removed', async () => {
    const [a, b] = [await importedItem('Aa'), await importedItem('Bb')]
    const index = buildLibrary([imported('friend', 'personal', [a, b])]).tables.items
    const missing = { nameHash: 'not-loaded', name: 'Elsewhere' }
    const byHash = { nameHash: a.nameHash, name: 'Aa', description: 'class wording' }
    expect(toggleFeature([missing, byHash], b.id, index)).toEqual([missing, byHash, { nameHash: b.nameHash, name: 'Bb', description: 'as imported', ref: b.id }])
    expect(toggleFeature([missing, byHash], a.id, index)).toEqual([missing])
  })
})
