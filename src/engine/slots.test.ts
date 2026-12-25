import { describe, expect, it } from 'vitest'
import { hookedItem, hookedTrait, testRules } from '../test/fixtures.ts'
import { computeSlots, slotLabels, type SlotInput } from './slots.ts'

const knife = hookedItem('item:knife', ['throwingKnife'])
const belt = hookedItem('item:belt', ['throwingKnifeBelt'], { slotModifier: 1 })
const bag = hookedItem('item:bag', ['scrollBag'], { slotModifier: 1 })
const book = hookedItem('item:book', ['spellbook'])
const twoHanded = hookedItem('item:2h', ['twoHandedWeapon'], { slotModifier: -1 })
const rope = hookedItem('item:rope', [])
const master = hookedTrait('trait:tkm', ['throwingKnifeMaster'])
const caster = hookedTrait('trait:sbc', ['spellbookCaster'])
const scrollmaster = hookedTrait('trait:sm', ['scrollmaster'])
const favoured = hookedTrait('trait:fw', ['favouredWeapon'])
const packRat = hookedTrait('trait:pr', [], { slotModifier: 1 })

function slots(partial: Partial<SlotInput>) {
  return computeSlots({ items: [], traits: [], knivesInBelt: 0, scrollsInBag: 0, ...partial }, testRules)
}

describe('item slots', () => {
  it('opens the base slots with no modifiers', () => {
    expect(slots({}).open).toBe(5)
  })

  it('counts the slots items take, with as many left as open entries', () => {
    expect(slots({ items: [twoHanded, rope] })).toMatchObject({ taken: 3, total: 5, used: 2, open: 4 })
    expect(slots({ items: [belt, rope] })).toMatchObject({ taken: 1, total: 5, used: 2, open: 6 })
  })

  it('applies item and trait slot modifiers', () => {
    expect(slots({ items: [twoHanded] }).open).toBe(4)
    expect(slots({ items: [twoHanded], traits: [packRat] }).open).toBe(5)
  })

  it('clamps to the minimum and maximum', () => {
    expect(slots({ items: [twoHanded, twoHanded, twoHanded, twoHanded] }).open).toBe(3)
    expect(slots({ traits: Array(9).fill(packRat) }).open).toBe(8)
  })

  it('makes the first loose throwing knife free', () => {
    expect(slots({ items: [knife] }).modifier).toBe(1)
    expect(slots({ items: [knife, knife, knife] }).modifier).toBe(1)
  })

  it('makes the first dagger free when the rules say so and there is no free knife', () => {
    const dagger = hookedItem('item:dagger', ['dagger'])
    const lightDagger = hookedItem('item:lightDagger', ['dagger'], { slotModifier: 1 })
    const rules = { ...testRules, itemSlots: { ...testRules.itemSlots, firstDaggerFree: true } }
    const modifier = (items: SlotInput['items']) =>
      computeSlots({ items, traits: [], knivesInBelt: 0, scrollsInBag: 0 }, rules).modifier
    expect(slots({ items: [dagger] }).modifier).toBe(0)
    expect(modifier([dagger, dagger])).toBe(1)
    expect(modifier([dagger, knife])).toBe(1)
    expect(modifier([lightDagger])).toBe(1)
  })

  it('fits two knives per slot for a throwing knife master', () => {
    // 5 knives: 1 free, 4 more need 2 slots, so 3 of the 5 entries are free.
    expect(slots({ items: Array(5).fill(knife), traits: [master] }).modifier).toBe(3)
  })

  it('lets a spellbook caster carry a spellbook for free', () => {
    expect(slots({ items: [book] }).modifier).toBe(0)
    expect(slots({ items: [book], traits: [caster] }).modifier).toBe(1)
  })

  it('frees the slot of a carried favoured weapon', () => {
    expect(slots({ items: [rope], traits: [favoured], favouredWeaponId: 'item:rope' }).modifier).toBe(1)
    expect(slots({ items: [], traits: [favoured], favouredWeaponId: 'item:rope' }).modifier).toBe(0)
  })

  it('charges extra belt knives a slot each, or half a slot for a master', () => {
    expect(slots({ items: [belt], knivesInBelt: 1 }).modifier).toBe(1)
    expect(slots({ items: [belt], knivesInBelt: 4 }).modifier).toBe(1 - 3)
    expect(slots({ items: [belt], knivesInBelt: 4, traits: [master] }).modifier).toBe(1 - 2)
  })

  it('charges scrolls a slot each, or a slot per three for a scrollmaster', () => {
    expect(slots({ items: [bag], scrollsInBag: 2 }).modifier).toBe(1 - 2)
    expect(slots({ items: [bag], scrollsInBag: 3, traits: [scrollmaster] }).modifier).toBe(0)
    expect(slots({ items: [bag], scrollsInBag: 4, traits: [scrollmaster] }).modifier).toBe(-1)
  })

  it('warns when more items are carried than slots are open', () => {
    const r = slots({ items: [twoHanded, rope, rope, rope, rope] })
    expect(r.open).toBe(4)
    expect(r.warnings.map((w) => w.code)).toEqual(['slots.over'])
  })
})

describe('slotLabels', () => {
  it('counts the slots each item takes', () => {
    expect(slotLabels([rope, twoHanded, belt, rope], 6)).toEqual([
      { label: 'Slot 1', over: false },
      { label: 'Slots 2–3', over: false },
      { label: 'No slot', over: false },
      { label: 'Slot 4', over: false },
      { label: 'Slot 5', over: false },
      { label: 'Slot 6', over: false },
    ])
  })

  it('marks items past the last slot', () => {
    expect(slotLabels([rope, twoHanded], 2).map((l) => l.over)).toEqual([false, true])
  })
})
