import { describe, expect, it } from 'vitest'
import type { Ability, Enemy, Item } from '../content/schema.ts'
import type { RangerSheet } from '../engine/ranger.ts'
import { enemyCard, packCards, rangerCards } from './cards.ts'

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
    const cards = rangerCards(sheet({ classAbilities: [{ name: 'Innate', description: 'From class' }], abilities: [ability('Zap', true), ability('Zap', true), ability('Dash')] }), {}, () => [])
    expect(cards.map((c) => [c.name, c.kind])).toEqual([
      ['Innate', 'Heroic ability'],
      ['Zap', 'Spell'],
      ['Zap', 'Spell'],
      ['Dash', 'Heroic ability'],
    ])
    expect(cards[0].text).toBe('From class')
  })

  it('merges repeated gear unless its uses are tracked, and skips gear without a description', () => {
    const cards = rangerCards(sheet({ items: [item('Nail'), item('Brew', 2), item('Nail'), item('Brew', 2), item('Mystery', undefined, '')] }), {}, () => [])
    expect(cards.map((c) => [c.name, c.count, c.uses])).toEqual([
      ['Nail', 2, undefined],
      ['Brew', undefined, 2],
      ['Brew', undefined, 2],
    ])
  })
})

describe('card colours', () => {
  it('follow what the card is', () => {
    const kinds = ['basic', 'herb', 'magicItem', 'magicalEquipment'] as const
    const cards = rangerCards(
      sheet({ abilities: [ability('Dash'), ability('Zap', true)], items: kinds.map((kind) => ({ ...item(kind), kind })) }),
      {},
      () => [],
    )
    expect(cards.map((c) => c.tone)).toEqual(['heroic', 'spell', 'gear', 'herb', 'magic', 'magic'])
  })
})

describe('enemyCard', () => {
  it('holds the stat line, notes and portrait', () => {
    expect(enemyCard(enemy('Blob', 5), 'data:x', 'The Mill')).toMatchObject({
      name: 'Blob',
      kind: 'Small',
      text: 'Lurks.',
      portrait: 'data:x',
      owner: 'The Mill',
      enemy: { xp: 2 },
    })
  })
})

describe('packCards', () => {
  const small = { cols: 1, rows: 1 }
  it('fills a page of nine, then starts another', () => {
    const places = packCards(Array(10).fill(small))
    expect(places[8]).toEqual({ page: 0, col: 2, row: 2 })
    expect(places[9]).toEqual({ page: 1, col: 0, row: 0 })
  })
  it('lets small cards fill the gap next to wide ones', () => {
    const wide = { cols: 2, rows: 1 }
    expect(packCards([wide, wide, small])).toEqual([
      { page: 0, col: 0, row: 0 },
      { page: 0, col: 0, row: 1 },
      { page: 0, col: 2, row: 0 },
    ])
  })
})
