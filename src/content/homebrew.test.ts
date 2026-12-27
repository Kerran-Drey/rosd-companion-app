import { describe, expect, it } from 'vitest'
import { buildHomebrewPack } from './homebrew.ts'
import { parseName } from './names.ts'
import { TABLES } from './schema.ts'

describe('homebrew pack', () => {
  it('builds a valid pack with the homebrew items and nothing else', async () => {
    const pack = await buildHomebrewPack()
    expect(pack.kind).toBe('builtin')
    expect(pack.items.map((i) => [i.name, i.hooks])).toEqual([
      ['Throwing Knife Belt', ['throwingKnifeBelt']],
      ['Scroll Bag', ['scrollBag']],
      ['Scroll', ['scroll']],
    ])
    for (const t of TABLES) if (t !== 'items') expect(pack[t]).toEqual([])
    expect(pack.rules).toBeUndefined()
  })
})

describe('names', () => {
  it('strips the sheet tags and stray line breaks', () => {
    expect(parseName('Fizz (Sp)\n')).toMatchObject({ display: 'Fizz', normalized: 'fizz', tags: ['spell'] })
    expect(parseName('Pouch (MI) (Utility)').tags).toEqual(['magicItem', 'utility'])
    expect(parseName('Odd (Sp) Class)').tags).toEqual(['spell', 'classOnly'])
    expect(parseName('Pike, Shiny (MW)')).toMatchObject({ base: 'pike', normalized: 'pike, shiny' })
    expect(parseName('Archer (Bow)').display).toBe('Archer (Bow)')
  })
})
