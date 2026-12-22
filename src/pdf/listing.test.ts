import { describe, expect, it } from 'vitest'
import { readListing } from './listing.ts'

const known = {
  items: [{ name: 'Moon Spear' }, { name: 'Tin Whistle' }, { name: 'Bread Knife' }, { name: 'Plain Coat' }],
  abilities: [{ name: 'Loud Song', isSpell: true }, { name: 'Long Nap', isSpell: false }],
}

describe('companion listings', () => {
  it('sorts gear, abilities, and traits and skills', () => {
    expect(readListing('2 Bread Knives, Plain Coat. Swimming +3, Tracking \u20131, Grumpy (when wet, or cold). Long Nap', known)).toEqual([
      {
        suffix: '',
        extraCost: 0,
        gear: ['Bread Knife', 'Bread Knife', 'Plain Coat'],
        spells: ['Long Nap'],
        traitsAndSkills: ['Swim +3', 'Track -1', 'Grumpy (when wet, or cold)'],
      },
    ])
  })

  it('counts a label up to the end of its sentence', () => {
    const [l] = readListing('Spells: Loud Song (x2), Unheard Hum. Shy', known)
    expect(l.spells).toEqual(['Loud Song x2', 'Unheard Hum'])
    expect(l.traitsAndSkills).toEqual(['Shy'])
  })

  it('makes one companion per choice of gear, with and without the paid spell', () => {
    const all = readListing('Moon Spear or Tin Whistle, 2 Spells, 3rd Spell (+10RP)', known)
    expect(all.map((l) => [l.suffix, l.extraCost, l.gear[0], l.spells[0]])).toEqual([
      [' (Moon Spear)', 0, 'Moon Spear', '2 Spells'],
      [' (Moon Spear) 3 Sp', 10, 'Moon Spear', '3 Spells'],
      [' (Tin Whistle)', 0, 'Tin Whistle', '2 Spells'],
      [' (Tin Whistle) 3 Sp', 10, 'Tin Whistle', '3 Spells'],
    ])
  })
})
