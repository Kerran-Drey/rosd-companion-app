import { describe, expect, it } from 'vitest'
import { hookedItem, hookedTrait, testRules } from '../test/fixtures.ts'
import { computeSlots, maxUses, type SlotInput } from './slots.ts'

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

const pouch = hookedItem('item:pouch', ['herbPouch'])
const herb = hookedItem('item:herb', [], { kind: 'herb' })
const dagger = hookedItem('item:dagger', ['dagger'])
const scroll = hookedItem('item:scroll', ['scroll'], { kind: 'scroll' })
const daggerFree = { ...testRules, itemSlots: { ...testRules.itemSlots, firstDaggerFree: true } }

const slots = (partial: Partial<SlotInput>, rules = testRules) => computeSlots({ items: [], traits: [], ...partial }, rules)
const taken = (partial: Partial<SlotInput>, rules = testRules) => slots(partial, rules).taken
const labels = (partial: Partial<SlotInput>) => slots(partial).items.map((i) => i.label)

describe('item slots', () => {
  it('has the base slots, empty', () => {
    expect(slots({})).toMatchObject({ total: 5, taken: 0, empty: ['Slot 1', 'Slot 2', 'Slot 3', 'Slot 4', 'Slot 5'] })
  })

  it('counts and labels the slots each item takes', () => {
    const r = slots({ items: [rope, twoHanded, belt, undefined] })
    expect(r.items.map((i) => i.label)).toEqual(['Slot 1', 'Slots 2–3', 'No slot', 'Slot 4'])
    expect(r).toMatchObject({ taken: 4, total: 5, empty: ['Slot 5'], used: 4, open: 5 })
  })

  it('adds slots from traits and roomy items, within the limits', () => {
    expect(slots({ traits: [packRat] }).total).toBe(6)
    expect(slots({ items: [hookedItem('item:sack', [], { slotModifier: 3 })] })).toMatchObject({ taken: 0, total: 7 })
    expect(slots({ traits: Array(9).fill(packRat) }).total).toBe(8)
  })

  it('makes the first throwing knife or dagger free', () => {
    expect([1, 2, 3].map((n) => taken({ items: Array(n).fill(knife) }))).toEqual([0, 1, 2])
    expect(taken({ items: [dagger] })).toBe(1)
    expect(taken({ items: [dagger, dagger] }, daggerFree)).toBe(1)
    expect(taken({ items: [dagger, knife] }, daggerFree)).toBe(1)
  })

  it('fits two knives in a slot for a throwing knife master, after the free one', () => {
    const count = [1, 2, 3, 4, 5, 6, 7].map((n) => taken({ items: Array(n).fill(knife), traits: [master] }))
    expect(count).toEqual([0, 1, 1, 2, 2, 3, 3])
    expect(labels({ items: [knife, rope, knife, knife, knife], traits: [master] })).toEqual(['No slot', 'Slot 1', 'Slot 2', 'Slot 2', 'Slot 3'])
  })

  it('frees the dagger instead when that saves a slot', () => {
    expect(taken({ items: [knife, knife, dagger], traits: [master] }, daggerFree)).toBe(1)
    expect(taken({ items: [knife, dagger], traits: [master] }, daggerFree)).toBe(1)
  })

  it('fits three scrolls in a slot for a scrollmaster', () => {
    const count = (traits: SlotInput['traits']) => [1, 3, 4, 6, 7].map((n) => taken({ items: Array(n).fill(scroll), traits }))
    expect(count([])).toEqual([1, 3, 4, 6, 7])
    expect(count([scrollmaster])).toEqual([1, 1, 2, 2, 3])
  })

  it('holds two herbs in a herb pouch', () => {
    expect(taken({ items: [herb, herb] })).toBe(2)
    expect(labels({ items: [herb, pouch, herb, herb] })).toEqual(['In pouch', 'Slot 1', 'In pouch', 'Slot 2'])
    expect(slots({ items: [pouch, herb] }).pouch).toEqual({ held: 1, room: 2 })
  })

  it('lets a spellbook caster carry a spellbook for free', () => {
    expect(taken({ items: [book] })).toBe(1)
    expect(taken({ items: [book, book], traits: [caster] })).toBe(1)
  })

  it('takes a slot less for the first favoured weapon', () => {
    expect(taken({ items: [rope, rope], traits: [favoured], favouredWeaponId: 'item:rope' })).toBe(1)
    expect(taken({ items: [twoHanded], traits: [favoured], favouredWeaponId: 'item:2h' })).toBe(1)
    expect(taken({ items: [rope], traits: [favoured], favouredWeaponId: 'item:2h' })).toBe(1)
  })

  it('counts belt knives and bagged scrolls together with loose ones', () => {
    for (const traits of [[], [master, scrollmaster]]) {
      for (let n = 0; n <= 7; n++) {
        const held = (loose: number) => ({
          knives: taken({ items: [belt, ...Array(loose).fill(knife)], knivesInBelt: n - loose, traits }),
          scrolls: taken({ items: [bag, ...Array(loose).fill(scroll)], scrollsInBag: n - loose, traits }),
        })
        const single = { knives: taken({ items: Array(n).fill(knife), traits }), scrolls: taken({ items: Array(n).fill(scroll), traits }) }
        expect(held(0)).toEqual(single)
        expect(held(Math.min(1, n))).toEqual(single)
      }
    }
    expect(labels({ items: [rope, belt], knivesInBelt: 3 })).toEqual(['Slot 1', 'Slots 2–3'])
    expect(taken({ items: [rope], knivesInBelt: 3 })).toBe(1)
  })

  it('charges extra belt knives a slot each, or half a slot for a master', () => {
    expect(taken({ items: [belt], knivesInBelt: 1 })).toBe(0)
    expect(taken({ items: [belt], knivesInBelt: 4 })).toBe(3)
    expect(taken({ items: [belt], knivesInBelt: 4, traits: [master] })).toBe(2)
  })

  it('charges scrolls in the bag a slot each, or a slot per three for a scrollmaster', () => {
    expect(taken({ items: [bag], scrollsInBag: 2 })).toBe(2)
    expect(taken({ items: [bag], scrollsInBag: 3, traits: [scrollmaster] })).toBe(1)
    expect(taken({ items: [bag], scrollsInBag: 4, traits: [scrollmaster] })).toBe(2)
  })

  it('warns when the items take more slots than there are', () => {
    const r = slots({ items: [twoHanded, rope, rope, rope, rope] })
    expect(r.items.map((i) => i.over)).toEqual([false, false, false, false, true])
    expect(r.warnings.map((w) => w.code)).toEqual(['slots.over'])
  })

  it('has a use for each knife in the belt and scroll in the bag', () => {
    const items = [belt, bag, belt, hookedItem('item:potion', [], { maxUses: 1 })]
    const uses = (held: object) => items.map((_, n) => maxUses(items, n, held))
    expect(uses({ knivesInBelt: 4, scrollsInBag: 2 })).toEqual([4, 2, undefined, 1])
    expect(uses({ knivesInBelt: 0 })).toEqual([undefined, undefined, undefined, 1])
  })
})
