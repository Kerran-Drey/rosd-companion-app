import { describe, expect, it } from 'vitest'
import { testPack, testRules } from '../test/fixtures.ts'
import { buildLibrary, followAliases } from './library.ts'
import { hashName } from './names.ts'
import type { ContentPack, Item } from './schema.ts'

const item = async (name: string, description: string): Promise<Item> => {
  const nameHash = await hashName(name)
  return {
    id: `item:${nameHash}`, name, nameHash, baseHash: nameHash, description, hooks: [], source: { pack: 'x' },
    kind: 'basic', utility: false, slotModifier: 0,
  }
}
const pack = (id: string, kind: ContentPack['kind'], more: Partial<ContentPack>): ContentPack => ({ ...testPack(more), id, kind, rules: more.rules })

describe('book and sheet together', () => {
  it('lets the book win, whichever was imported last', async () => {
    const book = pack('pdf:core', 'pdf', { items: [await item('Moon Spear', 'book')], rules: { ...testRules, source: 'book' } })
    const sheet = pack('personal:database', 'personal', { items: [await item('Moon Spear', 'sheet')], rules: { ...testRules, source: 'sheet' } })
    for (const packs of [[book, sheet], [sheet, book]]) {
      const lib = buildLibrary(packs)
      expect(lib.tables.items.all.map((i) => i.description)).toEqual(['book'])
      expect(lib.rules?.source).toBe('book')
    }
  })

  it('replaces a sheet entry with a typo, and follows it from saved rangers', async () => {
    const typo = await item('Moonspeer (Night)', 'sheet')
    const own = await item('Lucky Spoon', 'sheet')
    const right = await item('Moon Spear', 'book')
    const lib = buildLibrary([pack('pdf:core', 'pdf', { items: [right] }), pack('personal:database', 'personal', { items: [typo, own] })])
    expect(lib.tables.items.all.map((i) => i.name).sort()).toEqual(['Lucky Spoon', 'Moon Spear'])
    expect(lib.tables.items.byId.get(typo.id)?.name).toBe('Moon Spear')
    const saved = { build: { items: [own.id, typo.id] }, notes: 'x' }
    expect(followAliases(saved, lib.aliases)).toEqual({ build: { items: [own.id, right.id] }, notes: 'x' })
    const other = { build: { items: [own.id] } }
    expect(followAliases(other, lib.aliases)).toBe(other)
  })

  it('keeps two sheet entries apart when only one is the book\u2019s', async () => {
    const lib = buildLibrary([
      pack('pdf:core', 'pdf', { items: [await item('Moon Spear', 'book')] }),
      pack('personal:database', 'personal', { items: [await item('Moon Spear', 'sheet'), await item('Moon Spears', 'sheet')] }),
    ])
    expect(lib.tables.items.all.map((i) => i.name).sort()).toEqual(['Moon Spear', 'Moon Spears'])
  })

  it('keeps homebrew made in the app on top of the book', async () => {
    const lib = buildLibrary([
      pack('personal:homebrew', 'personal', { items: [await item('Moon Spear', 'mine')] }),
      pack('pdf:core', 'pdf', { items: [await item('Moon Spear', 'book')] }),
    ])
    expect(lib.tables.items.all.map((i) => i.description)).toEqual(['mine'])
  })

  it('shows the book\u2019s version of a rule instead of the sheet\u2019s', () => {
    const rule = (id: string, title: string) => ({ id, title, section: '', body: id, source: { pack: 'x' } })
    const lib = buildLibrary([
      pack('pdf:core', 'pdf', { quickRules: [rule('book', 'Mud Table')] }),
      pack('personal:gm', 'personal', { quickRules: [rule('sheet', 'MUD TABLE'), rule('own', 'Goats')] }),
    ])
    expect(lib.quickRules.map((q) => q.id).sort()).toEqual(['book', 'own'])
  })

  it('adds a supplement\u2019s numbers to the main rules', () => {
    const lib = buildLibrary([
      pack('pdf:heroes', 'pdf', { rulesPatch: { creation: { maxTraitBuildPoints: 7 } } }),
      pack('pdf:core', 'pdf', { rules: testRules }),
    ])
    expect(lib.rules?.creation).toEqual({ ...testRules.creation, maxTraitBuildPoints: 7 })
  })
})
