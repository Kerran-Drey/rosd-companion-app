import { describe, expect, it } from 'vitest'
import type { Ability } from '../content/schema.ts'
import { hookedItem, hookedTrait, testLibrary, testRules } from '../test/fixtures.ts'
import { OPEN_SLOT_COST, computeRanger, emptyBuild, type RangerBuild } from './ranger.ts'
import { itemSpells } from './spellbook.ts'

const ability = (name: string, extra: Partial<Ability> = {}): Ability => ({
  id: name, name, nameHash: name, hooks: [], source: { pack: 'test' }, isSpell: true, classOnly: false, rare: false, ...extra,
})
const lib = testLibrary({
  abilities: [ability('Spark'), ability('Mist'), ability('Secret', { classOnly: true }), ability('Kick', { isSpell: false })],
  items: [hookedItem('item:book', ['spellbook'], { name: 'Tome' }), hookedItem('item:rope', []), hookedItem('item:ring', ['spellRing'], { name: 'Band' })],
  traits: [hookedTrait('trait:caster', ['spellbookCaster'], { buildPoints: 1 })],
})
const sheet = (b: Partial<RangerBuild>) =>
  computeRanger({ ...emptyBuild('Tester'), abilityIds: ['Spark', 'Kick'], items: ['item:book'], ...b }, { players: 1, campaignXp: 0 }, lib, testRules)
const spells = (b: Partial<RangerBuild>) => itemSpells(sheet(b).spellbook, sheet(b).rings).map((s) => s.name)
const names = (list: Ability[] | undefined) => list?.map((a) => a.name)

describe('spellbook', () => {
  it('saves a spell the ranger knows', () => {
    expect(names(sheet({}).spellbook?.savedOptions)).toEqual(['Spark'])
    expect(spells({ savedSpellId: 'Spark' })).toEqual(['Spark (Saved)'])
    expect(spells({ savedSpellId: 'Mist' })).toEqual([])
  })

  it('needs the book to be carried', () => {
    expect(sheet({ savedSpellId: 'Spark', items: ['item:rope'] }).spellbook).toBeUndefined()
  })

  it('has an open slot for any spell but a class one, once bought', () => {
    const bought = { traitIds: ['trait:caster'], spellbookOpenSlot: true, openSpellId: 'Mist' }
    expect(names(sheet(bought).spellbook?.openOptions)).toEqual(['Mist', 'Spark'])
    expect(spells({ ...bought, savedSpellId: 'Spark' })).toEqual(['Spark (Saved)', 'Mist (Tome)'])
    expect(spells({ ...bought, openSpellId: 'Secret' })).toEqual([])
    expect(spells({ ...bought, spellbookOpenSlot: false })).toEqual([])
    expect(names(sheet(bought).spellbook?.savedOptions)).toEqual(['Spark'])
  })

  it('charges the open slot only with the trait', () => {
    const cost = (b: Partial<RangerBuild>) => sheet(b).buildPoints.traits
    expect(cost({ traitIds: ['trait:caster'] })).toBe(1)
    expect(cost({ traitIds: ['trait:caster'], spellbookOpenSlot: true })).toBe(1 + OPEN_SLOT_COST)
    expect(cost({ spellbookOpenSlot: true })).toBe(0)
  })

  it('gives each ring its own spell, for any spell but a class one', () => {
    const items = ['item:ring', 'item:rope', 'item:ring']
    expect(names(sheet({ items }).rings?.options)).toEqual(['Mist', 'Spark'])
    expect(spells({ items, ringSpellIds: ['Mist', '', 'Mist'] })).toEqual(['Mist (Band)', 'Mist (Band)'])
    expect(spells({ items, ringSpellIds: ['Secret', 'Spark'] })).toEqual([])
    const { rings } = sheet({ items, ringSpellIds: ['Mist', '', 'Mist'] })
    expect(new Set(itemSpells(undefined, rings).map((x) => x.key)).size).toBe(2)
  })
})
