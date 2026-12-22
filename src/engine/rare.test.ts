import { describe, expect, it } from 'vitest'
import { hookedItem, hookedTrait, testLibrary } from '../test/fixtures.ts'
import { emptyBuild } from './ranger.ts'
import { syncRareTraits } from './rare.ts'

const source = { pack: 'test' }
const ability = (id: string, rare: boolean, isSpell: boolean) => ({ id, name: id, nameHash: id, hooks: [], source, isSpell, classOnly: false, rare })
const lib = testLibrary({
  abilities: [ability('ability:rareA', true, false), ability('ability:rareS', true, true), ability('ability:plain', false, false)],
  traits: [
    hookedTrait('trait:rha', ['rareHeroicAbility']),
    hookedTrait('trait:rs', ['rareSpell']),
    hookedTrait('trait:rw', ['rareWeapon']),
  ],
  items: [hookedItem('item:odd', [], { kind: 'rare', name: 'Odd Blade' }), hookedItem('item:rope', [], { name: 'Rope' })],
  classes: [
    {
      id: 'class:k',
      name: 'Knight',
      nameHash: 'k',
      hooks: [],
      source,
      description: 'Trained with the Odd Blade.',
      buildPoints: 10,
      stats: { move: 6, fight: 2, shoot: 1, armour: 10, will: 4, health: 18 },
      skills: {},
      traits: [],
      limitations: [],
      innate: [{ nameHash: 'ability:rareA', name: 'rareA' }],
    },
  ],
})

describe('rare picks and their traits', () => {
  const base = emptyBuild('x')

  it('adds the matching trait for a rare ability, spell and weapon', () => {
    const next = syncRareTraits(base, { ...base, abilityIds: ['ability:rareA', 'ability:rareS', 'ability:plain'], items: ['item:odd'] }, lib)
    expect(next.traitIds.sort()).toEqual(['trait:rha', 'trait:rs', 'trait:rw'])
  })

  it('drops the trait with the last rare pick, and the picks with the trait', () => {
    const withAll = syncRareTraits(base, { ...base, abilityIds: ['ability:rareA'], items: ['item:odd', 'item:rope'] }, lib)
    const noAbility = syncRareTraits(withAll, { ...withAll, abilityIds: [] }, lib)
    expect(noAbility.traitIds).toEqual(['trait:rw'])
    const noTrait = syncRareTraits(noAbility, { ...noAbility, traitIds: [] }, lib)
    expect(noTrait.items).toEqual(['item:rope'])
  })

  it('keeps a trait the player chose before any rare pick', () => {
    const chosen = syncRareTraits(base, { ...base, traitIds: ['trait:rha'] }, lib)
    expect(syncRareTraits(chosen, { ...chosen, abilityIds: ['ability:plain'] }, lib).traitIds).toEqual(['trait:rha'])
  })

  it('needs no trait for what the class gives or names', () => {
    const k = { ...base, classId: 'class:k' }
    const next = syncRareTraits(k, { ...k, abilityIds: ['ability:rareA'], items: ['item:odd'] }, lib)
    expect(next.traitIds).toEqual([])
  })
})
