import { describe, expect, it } from 'vitest'
import type { Ability, Enemy, Item } from '../content/schema.ts'
import type { RangerSheet } from '../engine/ranger.ts'
import { chunk, enemyCards, healthRows, largestFitting, rangerCards } from './cards.ts'

const base = (name: string, description?: string) => ({ id: name, name, nameHash: name, description, hooks: [], source: { pack: 't' } })
const ability = (name: string, isSpell = false): Ability => ({ ...base(name, `${name} text`), isSpell, classOnly: false, rare: false })
const item = (name: string, maxUses?: number, description: string | undefined = `${name} text`): Item => ({
  ...base(name, description),
  baseHash: name,
  kind: 'basic',
  utility: false,
  slotModifier: 0,
  maxUses,
})
const enemy = (name: string, health: number | null): Enemy => ({
  ...base(name, 'Lurks.'),
  stats: { move: 1, fight: 1, shoot: 0, armour: 10, will: 0, health },
  notes: 'Small',
  xp: 2,
})
const sheet = (patch: Partial<RangerSheet>) => ({ name: 'Ada', classAbilities: [], abilities: [], items: [], ...patch }) as unknown as RangerSheet

describe('rangerCards', () => {
  it('gives every ability its own card, also one taken twice', () => {
    const cards = rangerCards(sheet({ classAbilities: [{ name: 'Innate', description: 'From class' }], abilities: [ability('Zap', true), ability('Zap', true), ability('Dash')] }), () => [])
    expect(cards.map((c) => [c.name, c.kind])).toEqual([
      ['Innate', 'Heroic ability'],
      ['Zap', 'Spell'],
      ['Zap', 'Spell'],
      ['Dash', 'Heroic ability'],
    ])
    expect(cards[0].text).toBe('From class')
  })

  it('merges repeated gear unless its uses are tracked, and skips gear without a description', () => {
    const cards = rangerCards(sheet({ items: [item('Nail'), item('Brew', 2), item('Nail'), item('Brew', 2), item('Mystery', undefined, '')] }), () => [])
    expect(cards.map((c) => [c.name, c.count, c.uses])).toEqual([
      ['Nail', 2, undefined],
      ['Brew', undefined, 2],
      ['Brew', undefined, 2],
    ])
  })
})

describe('enemyCards', () => {
  it('makes one card per known enemy, with its portrait', () => {
    const cards = enemyCards([enemy('Blob', 5), undefined], { Blob: 'data:x' }, 'The Mill')
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ name: 'Blob', kind: 'Small', text: 'Lurks.', portrait: 'data:x', owner: 'The Mill', enemy: { xp: 2 } })
  })
})

describe('layout helpers', () => {
  it('fits as many health rows as there is room for, and at least one', () => {
    expect(healthRows(5, 20, 4)).toBe(4)
    expect(healthRows(25, 20, 4)).toBe(2)
    expect(healthRows(200, 20, 4)).toBe(1)
    expect(healthRows(null, 20, 4)).toBe(0)
  })
  it('finds the largest count that fits', () => {
    expect(largestFitting(100, (n) => n <= 37)).toBe(37)
    expect(largestFitting(5, () => true)).toBe(5)
    expect(largestFitting(5, (n) => n === 0)).toBe(0)
  })
  it('splits cards into pages', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})
