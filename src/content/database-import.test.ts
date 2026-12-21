import { describe, expect, it } from 'vitest'
import { importDatabaseCsv, parseNumber } from './database-import.ts'
import { hashName } from './names.ts'

/** Build a CSV in the Database tab's layout from sparse cells. Names are invented. */
function csv(cells: Record<string, (string | number)[]>): string {
  const headers = [
    'ITEM LIST', 'Item Space Modifier', '', 'Max Uses', 'Item Description',
    'Heroic Abilities & Spells', 'Description', 'Injuries',
    'Traits', 'Traits Description', 'Trait BP Cost', 'Item Slot Modifier',
    'Limitations', 'Limitations Description', 'Limitations BP Reduction',
    'Classes', 'Class Abbreviation', 'Class BP', 'ClassMove', 'ClassFight', 'ClassShoot', 'ClassArmour', 'ClassWill', 'ClassHealth',
    'ClassAcrobatics', 'ClassAncientLore', 'ClassArmoury', 'ClassClimb', 'ClassLeadership', 'ClassNavigation', 'ClassPerception',
    'ClassPickLock', 'ClassReadRunes', 'ClassStealth', 'ClassStrength', 'ClassSurvival', 'ClassSwim', 'ClassTrack', 'ClassTraps',
    'Class Trait 1', '', 'Class Trait 2', '', 'Class Lim 1', '', 'Class Innate Spells and Abilities',
    'Rare Spells', 'RS Description', 'Rare Heroic Ability', 'RHA Description', 'Rare Weapon', 'RW Description',
    'Companion Type', 'Comp Move', 'Comp Fight', 'Comp Shoot', 'Comp Armor', 'Comp Will', 'Comp Health', 'Comp Traits & Skills', 'Comp Gear', 'Comp Ab&Sp', 'Comp RP',
    'Enemy Type', 'Enemy Move', 'Enemy Fight', 'Enemy Shoot', 'Enemy Armor', 'Enemy Will', 'Enemy Health', 'Enemy Traits', 'Enemy XP',
  ]
  const height = Math.max(...Object.values(cells).map((c) => c.length))
  const rows = [headers]
  for (let r = 0; r < height; r++) {
    rows.push(headers.map((_h, i) => String(cells[String(i)]?.[r] ?? '')))
  }
  // Duplicate header names (the blank description columns) are addressed by index.
  const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  return rows.map((r) => r.map(quote).join(',')).join('\n')
}

const H = (name: string, nth = 0) => {
  const idx: number[] = []
  const all = csv({}).split('\n')[0].split(',')
  all.forEach((h, i) => h === name && idx.push(i))
  return String(idx[nth])
}

describe('Database tab import', () => {
  it('reads numbers in either decimal style', () => {
    expect(parseNumber('0,5')).toBe(0.5)
    expect(parseNumber('0.5')).toBe(0.5)
    expect(parseNumber('-1')).toBe(-1)
    expect(parseNumber('-')).toBeUndefined()
    expect(parseNumber('')).toBeUndefined()
  })

  it('splits tags from names and types every table', async () => {
    const { pack, report } = await importDatabaseCsv(
      csv({
        [H('ITEM LIST')]: ['Glow Stick (MI)', 'Pike, Shiny (MW)', 'Throwing Knife Belt (Utility)'],
        [H('Item Space Modifier')]: ['', '-1', '1'],
        [H('Max Uses')]: ['3'],
        [H('Item Description')]: ['Glows.'],
        [H('Heroic Abilities & Spells')]: ['Big Hit', 'Zap (Sp)', 'Fizz (Sp)\n'],
        [H('Description')]: ['Hits hard.', 'Zaps.', 'Fizzes.'],
        [H('Injuries')]: ['Stubbed Toe'],
        [H('Traits')]: ['Lucky', 'Hoarder'],
        [H('Traits Description')]: ['Rerolls.', 'Carries more.'],
        [H('Trait BP Cost')]: ['0,5', '1'],
        [H('Item Slot Modifier')]: ['', '1'],
        [H('Limitations')]: ['Clumsy (Mj)', 'Sneezy (Mn)'],
        [H('Limitations BP Reduction')]: ['1', '0,5'],
        [H('Classes')]: ['Test Order'],
        [H('Class Abbreviation')]: ['TO'],
        [H('Class BP')]: ['9'],
        [H('ClassMove')]: ['6'],
        [H('ClassFight')]: ['2'],
        [H('ClassShoot')]: ['1'],
        [H('ClassArmour')]: ['10'],
        [H('ClassWill')]: ['4'],
        [H('ClassHealth')]: ['18'],
        [H('ClassStealth')]: ['2'],
        [H('Class Trait 1')]: ['Lucky'],
        [String(Number(H('Class Trait 1')) + 1)]: ['Order members are lucky.'],
        [H('Class Trait 2')]: ['Order Secret'],
        [String(Number(H('Class Trait 2')) + 1)]: ['A secret.'],
        [H('Class Lim 1')]: ['Vow of Silence (CL)'],
        [H('Class Innate Spells and Abilities')]: ['Zap (Sp),Missing Thing'],
        [H('Rare Spells')]: ['Glimmer (Sp) (Class)'],
        [H('RS Description')]: ['Glimmers.'],
        [H('Rare Weapon')]: ['Odd Blade'],
        [H('Companion Type')]: ['Helper'],
        [H('Comp Move')]: ['6'],
        [H('Comp Fight')]: ['1'],
        [H('Comp RP')]: ['15'],
        [H('Enemy Type')]: ['Blob'],
        [H('Enemy Move')]: ['-'],
        [H('Enemy XP')]: ['4'],
      }),
    )
    expect(report.counts).toEqual({
      items: 4,
      abilities: 4,
      traits: 3,
      limitations: 3,
      classes: 1,
      injuries: 1,
      companions: 1,
      enemies: 1,
    })
    const item = (n: string) => pack.items.find((i) => i.name === n)!
    expect(item('Glow Stick')).toMatchObject({ kind: 'magicItem', maxUses: 3, description: 'Glows.' })
    expect(item('Pike, Shiny')).toMatchObject({ kind: 'magicWeapon', slotModifier: -1, baseHash: await hashName('Pike') })
    expect(item('Throwing Knife Belt')).toMatchObject({ utility: true, slotModifier: 1, hooks: ['throwingKnifeBelt'] })
    expect(item('Odd Blade').kind).toBe('rare')

    const ability = (n: string) => pack.abilities.find((a) => a.name === n)!
    expect(ability('Big Hit').isSpell).toBe(false)
    expect(ability('Fizz')).toMatchObject({ isSpell: true, description: 'Fizzes.' })
    expect(ability('Glimmer')).toMatchObject({ isSpell: true, classOnly: true, rare: true })

    expect(pack.traits.find((t) => t.name === 'Lucky')).toMatchObject({ buildPoints: 0.5 })
    expect(pack.traits.find((t) => t.name === 'Hoarder')).toMatchObject({ slotModifier: 1 })
    expect(pack.limitations.map((l) => [l.name, l.severity, l.refund])).toEqual([
      ['Clumsy', 'major', 1],
      ['Sneezy', 'minor', 0.5],
      ['Vow of Silence', 'class', 0],
    ])

    const cls = pack.classes[0]
    expect(cls).toMatchObject({ abbreviation: 'TO', buildPoints: 9, skills: { stealth: 2 } })
    expect(cls.stats).toEqual({ move: 6, fight: 2, shoot: 1, armour: 10, will: 4, health: 18 })
    expect(cls.traits.map((t) => [t.name, t.ref])).toEqual([
      ['Lucky', `trait:${await hashName('Lucky')}`],
      ['Order Secret', `trait:${await hashName('Order Secret')}`],
    ])
    expect(pack.traits.find((t) => t.name === 'Order Secret')?.description).toBe('A secret.')
    expect(cls.innate.map((f) => f.name)).toEqual(['Zap', 'Missing Thing'])
    expect(report.issues.map((i) => i.message)).toEqual([expect.stringContaining('Missing Thing')])

    expect(pack.companions[0]).toMatchObject({ recruitmentCost: 15, stats: { move: 6, fight: 1, shoot: null } })
    expect(pack.enemies[0]).toMatchObject({ xp: 4, stats: { move: null } })
  })

  it('reports a file that is not the Database tab', async () => {
    const { report } = await importDatabaseCsv('a,b\n1,2')
    expect(report.issues[0].message).toMatch(/does not look like the Database tab/)
  })

  it('gives the same ids on every import', async () => {
    const text = csv({ [H('ITEM LIST')]: ['Thing'] })
    const a = await importDatabaseCsv(text)
    const b = await importDatabaseCsv(text)
    expect(a.pack.items[0].id).toBe(b.pack.items[0].id)
  })
})

describe('quick rules columns', () => {
  it('reads optional rules reminders, carrying the section down', async () => {
    const text = [
      'ITEM LIST,Heroic Abilities & Spells,Traits,Classes,Quick Rule Section,Quick Rule,Quick Rule Text',
      ',,,,Turn,Wake up,Everyone yawns.',
      ',,,,,Stretch,"Then, they stretch."',
      ',,,,Fights,Bonk,',
    ].join('\n')
    const { pack } = await importDatabaseCsv(text)
    expect(pack.quickRules.map((q) => [q.section, q.title, q.body])).toEqual([
      ['Turn', 'Wake up', 'Everyone yawns.'],
      ['Turn', 'Stretch', 'Then, they stretch.'],
      ['Fights', 'Bonk', ''],
    ])
  })
})
