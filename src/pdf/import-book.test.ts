import { describe, expect, it } from 'vitest'
import { buildLibrary } from '../content/library.ts'
import { hashName, sha256Hex16 } from '../content/names.ts'
import { TestPage } from '../test/book.ts'
import { headingKey } from './flow.ts'
import { importBook, UnknownBookError } from './import-book.ts'
import type { BookRecipe } from './recipes.ts'
import { applyReview, compareWithLibrary } from './review.ts'

const h = (s: string) => sha256Hex16(headingKey(s))

/** An invented book: every name and number here is made up. */
const pages = () => [
  new TestPage()
    .chapter('Pots and Pans')
    .section('Things to Carry')
    .entry('MOON SPEAR')
    .line('A long pole with a moon on it. It takes')
    .line('up two item slots.')
    .indented('It glows a little at night.')
    .entry('TIN WHISTLE')
    .line('Can only be used once.')
    .right()
    .section('Quiet Tricks')
    .entry('LONG NAP')
    .line('The hero sleeps until noon.')
    .page(1),
  new TestPage()
    .section('Friends')
    .entry('GOAT HERDER')
    .line('He has many goats and no patience for')
    .line('anyone who does not.')
    .block(560, 'Goat Herder', 'RP', '15', ['6', '+1', '+0', '10', '+2', '12'], ['Moon Spear, Climbing +2,', 'Long Nap'])
    .page(2),
  new TestPage()
    .section('Trouble')
    .entry('MUD HERONS')
    .line('Tall and rude birds.')
    .block(600, 'Mud Heron', 'XP', '3', [undefined, '+2', '+0', '11', '+1', '7'])
    .page(3),
  new TestPage()
    .chapter('The Baker')
    .section('Creating a Baker')
    .entry('TRAITS')
    .runIn('Early Riser', 'Bakers wake up before')
    .line('everyone else.')
    .entry('LIMITATIONS')
    .runIn('Floury', 'Never clean.')
    .entry('BUILD POINTS')
    .line('Bakers have 8 Build Points available.')
    .right()
    .entry('RECRUITMENT')
    .line('Bakers start with 70 Recruitment Points.')
    .entry('SKILLS')
    .line('\u2022 Swim: +2')
    .line('\u2022 Track: \u20131')
    .stats(120, ['6', '+1', '+0', '10', '+3', '16'])
    .page(4),
  new TestPage()
    .section('Washing Up')
    .line('Roll a die for each plate. A roll of')
    .line('7. That is a poor roll.')
    .line('1. Fill the sink with a')
    .indented('lot of water.')
    .line('2. Scrub.')
    .line('Then look at the table below.')
    .at('SOAP TABLE', 100, 560)
    .at('Die Roll', 60, 540, 12, 'bold')
    .at('Soap', 160, 540, 12, 'bold')
    .at('1\u20135', 70, 520)
    .at('None', 150, 520)
    .at('6+', 73, 490)
    .at('Plenty of', 150, 497)
    .at('soap', 150, 483)
    .at('DRYING', 55, 440, 15, 'caps')
    .at('A towel is needed for every single plate, and for most of the larger spoons too.', 55, 420)
    .right()
    .line('A plate is clean when it shines, or when')
    .line('nobody is looking at it.')
    .page(5),
]

const recipe = async (): Promise<BookRecipe> => ({
  id: 'kitchen',
  label: 'The Kitchen Book',
  packId: 'pdf:kitchen',
  marks: [await h('Things to Carry'), await h('Quiet Tricks'), await h('Friends')],
  lists: [
    { heading: await h('Things to Carry'), as: { table: 'items', kind: 'basic' } },
    { heading: await h('Quiet Tricks'), as: { table: 'abilities', isSpell: false } },
  ],
  options: { chapter: 'none', traits: 'none', limitations: 'none', major: 'none', minor: 'none' },
  reference: [
    {
      title: 'Kitchen rules',
      rules: [{ heading: await h('Washing Up'), boxes: true }, { table: await h('SOAP TABLE') }, { heading: await h('Not There') }],
    },
  ],
  expected: { items: 2, enemies: 2 },
})

const read = async (library = buildLibrary([])) => importBook(pages(), { library, recipes: [await recipe()] })

describe('importing a book', () => {
  it('reads lists with their own descriptions and printed pages', async () => {
    const { pack } = await read()
    expect(pack.items.map((i) => [i.name, i.slotModifier, i.maxUses, i.source.page])).toEqual([
      ['Moon Spear', -1, undefined, 1],
      ['Tin Whistle', 0, 1, 1],
    ])
    expect(pack.items[0].id).toBe(`item:${await hashName('Moon Spear')}`)
    expect(pack.items[0].description).toBe('A long pole with a moon on it. It takes up two item slots.\nIt glows a little at night.')
    expect(pack.abilities).toMatchObject([{ name: 'Long Nap', isSpell: false, description: 'The hero sleeps until noon.' }])
  })

  it('reads companions with sorted notes', async () => {
    const { pack } = await read()
    expect(pack.companions).toMatchObject([
      {
        name: 'Goat Herder',
        recruitmentCost: 15,
        stats: { move: 6, fight: 1, shoot: 0, armour: 10, will: 2, health: 12 },
        gear: 'Moon Spear',
        traitsAndSkills: 'Climb +2',
        spells: 'Long Nap',
        description: 'He has many goats and no patience for anyone who does not.',
      },
    ])
  })

  it('reads a class chapter', async () => {
    const { pack, issues } = await read()
    expect(pack.classes).toMatchObject([
      {
        name: 'Baker',
        buildPoints: 8,
        recruitmentPoints: 70,
        stats: { move: 6, health: 16 },
        skills: { swim: 2, track: -1 },
        traits: [{ name: 'Early Riser', description: 'Bakers wake up before everyone else.' }],
        limitations: [{ name: 'Floury' }],
      },
    ])
    expect(pack.traits).toMatchObject([{ name: 'Early Riser', buildPoints: 0, classOnly: true }])
    expect(issues.some((i) => i.table === 'classes' && /read 2 of/.test(i.message))).toBe(true)
  })

  it('reads rules sections and tables for the Rules tab, and says when one is not there', async () => {
    const { pack, issues } = await read()
    expect(pack.quickRules).toMatchObject([
      {
        section: 'Kitchen rules',
        title: 'Washing Up',
        source: { pack: 'pdf:kitchen', page: 5 },
        body: [
          'Roll a die for each plate. A roll of 7. That is a poor roll.',
          '1. Fill the sink with a lot of water.',
          '2. Scrub.',
          'Then look at the table below.',
          'A plate is clean when it shines, or when nobody is looking at it.',
          '',
          'Drying',
          'A towel is needed for every single plate, and for most of the larger spoons too.',
        ].join('\n'),
      },
      { title: 'Soap Table', rows: [['Die Roll', 'Soap'], ['1\u20135', 'None'], ['6+', 'Plenty of soap']] },
    ])
    expect(issues.some((i) => i.message.startsWith('1 section or table'))).toBe(true)
  })

  it('flags a stat the table does not have, a wrong count, and rules it cannot find', async () => {
    const { pack, issues } = await read()
    const heron = pack.enemies[0]
    expect(heron).toMatchObject({ name: 'Mud Heron', xp: 3, stats: { move: null, fight: 2 }, description: 'Tall and rude birds.' })
    expect(issues.find((i) => i.id === heron.id)?.stats).toEqual(['move'])
    expect(issues.some((i) => i.table === 'enemies' && i.message.startsWith('Found 1'))).toBe(true)
    expect(issues.some((i) => i.table === 'rules')).toBe(true)
  })

  it('fills a missing stat with the value the player had', async () => {
    const { pack } = await read()
    const mine = applyReview(
      { ...pack, id: 'personal:sheet', kind: 'personal' },
      { leaveOut: new Set(), stats: new Map([[pack.enemies[0].id, { move: 9 }]]) },
    )
    expect((await read(buildLibrary([mine]))).pack.enemies[0].stats.move).toBe(9)
  })

  it('does not accept another book, or a scan without text', async () => {
    const recipes = [{ ...(await recipe()), marks: ['0000000000000000'] }]
    await expect(importBook(pages(), { recipes })).rejects.toThrow(UnknownBookError)
    await expect(importBook([{ page: 1, width: 612, height: 792, runs: [] }])).rejects.toThrow(/only pictures/)
  })
})

describe('the review', () => {
  it('leaves entries out and applies the stats filled in', async () => {
    const { pack } = await read()
    const id = pack.enemies[0].id
    const out = applyReview(pack, { leaveOut: new Set([pack.items[0].id]), stats: new Map([[id, { move: 7 }]]) })
    expect(out.items.map((i) => i.name)).toEqual(['Tin Whistle'])
    expect(out.enemies[0].stats).toMatchObject({ move: 7, fight: 2 })
  })

  it('lists the numbers that differ from what the player had', async () => {
    const { pack } = await read()
    const herder = pack.companions[0]
    const sheet = { ...pack, id: 'personal:sheet', kind: 'personal' as const, companions: [{ ...herder, recruitmentCost: 12 }] }
    expect(compareWithLibrary(pack, buildLibrary([sheet]))).toEqual([
      { table: 'companions', name: 'Goat Herder', changes: ['recruitment cost 12, now 15'] },
    ])
  })
})
