import { describe, expect, it } from 'vitest'
import { computeRanger, emptyBuild } from '../engine/ranger.ts'
import { testRules } from '../test/fixtures.ts'
import { buildHomebrewPack } from './homebrew.ts'
import { buildLibrary } from './library.ts'
import { parseName } from './names.ts'

describe('homebrew pack', () => {
  it('builds a valid pack with the Blood Knight and its items', async () => {
    const pack = await buildHomebrewPack()
    expect(pack.kind).toBe('builtin')
    expect(pack.classes.map((c) => c.name)).toEqual(['Blood Knight'])
    expect(pack.items.map((i) => [i.name, i.hooks])).toEqual([
      ['Throwing Knife Belt', ['throwingKnifeBelt']],
      ['Scroll Bag', ['scrollBag']],
      ['Scroll', ['scroll']],
    ])
    expect(pack.abilities.map((a) => a.name)).toEqual(['Vampiric Bite', 'Swarm of Bats'])
    expect(pack.rules).toBeUndefined()
  })

  it('plays a Blood Knight with only the homebrew pack loaded', async () => {
    const lib = buildLibrary([await buildHomebrewPack()])
    const knight = lib.tables.classes.all[0]
    const sheet = computeRanger({ ...emptyBuild('Vlad'), classId: knight.id }, { players: 1, campaignXp: 0 }, lib, testRules)
    expect(sheet.buildPoints.budget).toBe(9)
    expect(sheet.stats).toEqual({ move: 6, fight: 2, shoot: 1, armour: 10, will: 4, health: 18 })
    expect(sheet.skills.ancientLore).toBe(3)
    // The book trait it refers to is absent until the book is imported.
    expect(sheet.traits.map((t) => t.name)).toEqual(['Nightstalker', 'Innate Abilities and Spells'])
    expect(sheet.limitations).toHaveLength(3)
  })

  it('names nothing from the books except by hash', async () => {
    const pack = await buildHomebrewPack()
    const refs = pack.classes[0].traits.concat(pack.classes[0].innate).filter((f) => f.name.startsWith('Book entry'))
    expect(refs).toHaveLength(2)
    for (const f of refs) expect(f.nameHash).toMatch(/^[0-9a-f]{16}$/)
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
