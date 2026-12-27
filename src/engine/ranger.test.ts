import { describe, expect, it } from 'vitest'
import type { Ability, Injury, Limitation, RangerClass } from '../content/schema.ts'
import { hookedItem, hookedTrait, testLibrary, testRules } from '../test/fixtures.ts'
import { computeRanger, emptyBuild, formatWithDamage, levelOptions, type RangerBuild, withoutLevel } from './ranger.ts'

const source = { pack: 'test' }
const ability = (id: string): Ability => ({ id, name: id, nameHash: id, hooks: [], source, isSpell: false, classOnly: false, rare: false })
const limitation = (id: string, severity: Limitation['severity'], refund: number): Limitation => ({
  id, name: id, nameHash: id, hooks: [], source, severity, refund,
})
const injury = (id: string, hooks: string[]): Injury => ({ id, name: id, nameHash: id, hooks, source })

const knight: RangerClass = {
  id: 'class:knight',
  name: 'Test Knight',
  nameHash: 'knight',
  hooks: [],
  source,
  buildPoints: 9,
  stats: { move: 5, fight: 2, shoot: 0, armour: 9, will: 3, health: 15 },
  skills: { armoury: 2, leadership: 1, traps: -2 },
  traits: [{ nameHash: 'hap', name: 'hap', ref: 'trait:hap' }],
  limitations: [{ nameHash: 'cl', name: 'cl', ref: 'limitation:cl' }],
  innate: [],
}

const lib = testLibrary({
  classes: [knight],
  traits: [
    hookedTrait('trait:hap', ['heavyArmourProficient'], { buildPoints: 0 }),
    hookedTrait('trait:insp', ['inspirational']),
    hookedTrait('trait:hardy', ['endureHardship']),
    hookedTrait('trait:twf', ['twoWeaponFighter']),
    hookedTrait('trait:packrat', [], { buildPoints: 1, slotModifier: 1 }),
  ],
  limitations: [limitation('limitation:cl', 'class', 0), limitation('limitation:major', 'major', 1), limitation('limitation:minor', 'minor', 0.5), limitation('limitation:minor2', 'minor', 0.5)],
  abilities: ['a1', 'a2', 'a3', 'a4'].map((a) => ability(`ability:${a}`)),
  items: [
    hookedItem('item:heavy', ['heavyArmour']),
    hookedItem('item:shield', ['shield']),
    hookedItem('item:2h', ['twoHandedWeapon'], { slotModifier: -1 }),
    hookedItem('item:hand', ['handWeapon']),
    hookedItem('item:dagger', ['dagger']),
    hookedItem('item:rope', []),
  ],
  injuries: [injury('injury:leg', ['smashedLeg']), injury('injury:arm', ['crushedArm']), injury('injury:toes', ['lostToes'])],
})

function build(partial: Partial<RangerBuild>): RangerBuild {
  return { ...emptyBuild('Tester'), ...partial }
}

const ctx = { players: 1, campaignXp: 0 }

describe('ranger creation', () => {
  it('uses the default stats and budget without a class', () => {
    const sheet = computeRanger(build({}), ctx, lib, testRules)
    expect(sheet.stats).toEqual(testRules.creation.baseStats)
    expect(sheet.buildPoints.budget).toBe(12)
    expect(sheet.buildPoints.remaining).toBe(12)
    expect(sheet.warnings.map((w) => w.code)).toContain('bp.unspent')
  })

  it('tracks every build point spend and refund', () => {
    const sheet = computeRanger(
      build({
        classId: 'class:knight',
        statBuildPoints: { move: 1, will: 1 },
        skillPoints: { climb: 1, swim: 1, stealth: 1, track: 1, perception: 1, survival: 1, acrobatics: 1, navigation: 1 },
        abilityIds: ['ability:a1', 'ability:a2'],
        traitIds: ['trait:insp'],
        limitationIds: ['limitation:major', 'limitation:minor'],
        recruitmentBuildPoints: 1,
      }),
      ctx,
      lib,
      testRules,
    )
    expect(sheet.buildPoints).toEqual({
      budget: 9,
      stats: 2,
      skills: 2,
      abilities: 2,
      traits: 0.5,
      limitationRefund: 1.5,
      recruitment: 1,
      remaining: 9 - 2 - 2 - 2 - 0.5 + 1.5 - 1,
    })
    expect(sheet.stats.move).toBe(6)
    expect(sheet.stats.will).toBe(4)
    // Class skill modifiers plus the trait's Leadership bonus.
    expect(sheet.skills.armoury).toBe(2)
    expect(sheet.skills.leadership).toBe(1 + 2)
    expect(sheet.skills.climb).toBe(1)
    expect(sheet.skills.traps).toBe(-2)
    // Class trait and class limitation are added automatically.
    expect(sheet.traits.map((t) => t.id)).toEqual(['trait:hap', 'trait:insp'])
    expect(sheet.limitations.map((l) => l.id)).toEqual(['limitation:cl', 'limitation:major', 'limitation:minor'])
  })

  it('flags over-limit choices', () => {
    const sheet = computeRanger(
      build({
        statBuildPoints: { move: 2, fight: 1 },
        skillPoints: { climb: 3, swim: 1 },
        abilityIds: ['ability:a1', 'ability:a2', 'ability:a3', 'ability:a4'],
        traitIds: ['trait:insp', 'trait:hardy', 'trait:packrat'],
        limitationIds: ['limitation:major', 'limitation:minor', 'limitation:minor2'],
        recruitmentBuildPoints: 3,
      }),
      ctx,
      lib,
      testRules,
    )
    const codes = sheet.warnings.map((w) => w.code)
    expect(codes).toEqual(
      expect.arrayContaining([
        'stats.tooManyBp',
        'stats.perStat',
        'skills.perSkill',
        'abilities.tooManyBp',
        'traits.tooManyBp',
        'limitations.tooMany',
        'recruitment.tooManyBp',
      ]),
    )
  })

  it('warns about unknown content instead of failing', () => {
    const sheet = computeRanger(build({ items: ['item:missing'] }), ctx, lib, testRules)
    expect(sheet.warnings.map((w) => w.code)).toContain('content.missing')
  })
})

describe('gear, injuries and conditions', () => {
  it('applies armour and the heavy armour move penalty', () => {
    const sheet = computeRanger(build({ items: ['item:heavy', 'item:shield'] }), ctx, lib, testRules)
    expect(sheet.stats.armour).toBe(9 + 3 + 1)
    expect(sheet.stats.move).toBe(5 - 2)
  })

  it('waives the heavy armour move penalty for the proficient trait', () => {
    const sheet = computeRanger(build({ classId: 'class:knight', items: ['item:heavy'] }), ctx, lib, testRules)
    expect(sheet.stats.move).toBe(5)
    expect(sheet.stats.armour).toBe(9 + 3)
  })

  it('adds weapon damage modifiers once per weapon kind', () => {
    const sheet = computeRanger(build({ items: ['item:2h', 'item:2h'] }), ctx, lib, testRules)
    expect(sheet.damage.fight).toBe(3)
    expect(formatWithDamage(sheet.stats.fight, sheet.damage.fight)).toBe('1 (+3d)')
  })

  it('gives a two-weapon fighter extra damage with a hand weapon and dagger', () => {
    const without = computeRanger(build({ items: ['item:hand', 'item:dagger'] }), ctx, lib, testRules)
    const withTrait = computeRanger(build({ traitIds: ['trait:twf'], items: ['item:hand', 'item:dagger'] }), ctx, lib, testRules)
    expect(without.damage.fight).toBe(0)
    expect(withTrait.damage.fight).toBe(1)
  })

  it('applies injuries, including the same injury twice', () => {
    const sheet = computeRanger(build({ injuries: ['injury:leg', 'injury:arm', 'injury:toes', 'injury:toes'] }), ctx, lib, testRules)
    expect(sheet.stats.move).toBe(5 - 1 - 0.5 - 0.5)
    expect(sheet.stats.fight).toBe(0)
    expect(sheet.baseStats.move).toBe(5)
  })

  it('applies disease, bad wounds and hunger', () => {
    const conditions = { poisoned: false, diseased: true, badlyWounded: true, hunger: 2 }
    const sheet = computeRanger(build({ conditions }), ctx, lib, testRules)
    expect(sheet.stats).toMatchObject({ fight: 0, shoot: 0, will: 2, health: 15 - 2 - 4 - 6 })
    expect(sheet.warnings.map((w) => w.code)).not.toContain('condition.poisoned')
    const hardy = computeRanger(build({ traitIds: ['trait:hardy'], conditions: { ...conditions, diseased: false, badlyWounded: false } }), ctx, lib, testRules)
    expect(hardy.stats.health).toBe(15 - 2)
  })
})

describe('levelling', () => {
  it('derives level from campaign XP plus the starting level', () => {
    expect(computeRanger(build({}), { players: 1, campaignXp: 25 }, lib, testRules).level).toBe(2)
    expect(computeRanger(build({ startingLevel: 3 }), { players: 1, campaignXp: 20 }, lib, testRules).level).toBe(4)
  })

  it('applies each level choice and the rotation', () => {
    const sheet = computeRanger(
      build({
        limitationIds: ['limitation:minor'],
        levels: [
          { kind: 'skills', skills: { climb: 1, swim: 1, track: 1 } },
          { kind: 'stats', stat: 'fight' },
          { kind: 'recruitment' },
          { kind: 'heroic', abilityId: 'ability:a3' },
          { kind: 'buyOffLimitation', limitationId: 'limitation:minor' },
          { kind: 'trait', traitId: 'trait:insp' },
        ],
      }),
      { players: 1, campaignXp: xpFor(6) },
      lib,
      testRules,
    )
    expect(sheet.level).toBe(6)
    expect(sheet.skills.climb).toBe(1)
    expect(sheet.stats.fight).toBe(2)
    expect(sheet.baseRecruitmentPoints).toBe(85)
    expect(sheet.abilities.map((a) => a.id)).toEqual(['ability:a3'])
    expect(sheet.limitations).toEqual([])
    expect(sheet.boughtOffLimitations.map((l) => l.id)).toEqual(['limitation:minor'])
    expect(sheet.traits.map((t) => t.id)).toEqual(['trait:insp'])
    expect(sheet.warnings.map((w) => w.code)).not.toContain('level.wrongBonus')
  })

  it('lets a limitation be bought off at any level, not only the first four', () => {
    const levels = Array.from({ length: 7 }, () => ({ kind: 'none' as const }))
    const sheet = computeRanger(
      build({ limitationIds: ['limitation:minor'], levels: [...levels, { kind: 'buyOffLimitation', limitationId: 'limitation:minor' }] }),
      { players: 1, campaignXp: xpFor(8) },
      lib,
      testRules,
    )
    expect(sheet.limitations).toEqual([])
  })

  it('flags a choice that does not match the level bonus, caps and pending levels', () => {
    const sheet = computeRanger(
      build({
        levels: [
          { kind: 'recruitment' },
          { kind: 'stats', stat: 'fight' },
          { kind: 'none' },
          { kind: 'skills', skills: { climb: 2 } },
        ],
      }),
      { players: 1, campaignXp: xpFor(3) },
      lib,
      testRules,
    )
    const codes = sheet.warnings.map((w) => w.code)
    expect(codes).toContain('level.wrongBonus')
    expect(codes).toContain('level.unchosen')
    expect(codes).toContain('level.ahead')
  })

  it('warns when a stat passes its levelling cap', () => {
    const sheet = computeRanger(
      build({ statBuildPoints: { move: 1 }, levels: [{ kind: 'none' }, { kind: 'stats', stat: 'move' }] }),
      { players: 1, campaignXp: xpFor(2) },
      lib,
      testRules,
    )
    expect(sheet.stats.move).toBe(7)
    expect(sheet.warnings.map((w) => w.code)).toContain('stats.cap')
  })
})

describe('what a level raises stats and skills from', () => {
  const levels: RangerBuild['levels'] = [
    { kind: 'skills', skills: { climb: 2 } },
    { kind: 'stats', stat: 'fight' },
    { kind: 'none' },
    { kind: 'none' },
    { kind: 'skills', skills: { climb: 1 } },
  ]
  const b = build({ skillPoints: { climb: 1 }, levels })
  const at = (level: number) => computeRanger(b, { players: 1, campaignXp: xpFor(level) }, lib, testRules)

  it('leaves out the level itself and keeps the others', () => {
    const sheet = at(5)
    expect(sheet.skills.climb).toBe(4)
    expect(withoutLevel(1, b, sheet).skills.climb).toBe(2)
    expect(withoutLevel(5, b, sheet).skills.climb).toBe(3)
    expect(withoutLevel(2, b, sheet).stats.fight).toBe(sheet.levelledStats.fight - 1)
    expect(withoutLevel(1, b, sheet).stats).toEqual(sheet.levelledStats)
  })

  it('takes nothing off for a level not yet reached', () => {
    const sheet = at(1)
    expect(withoutLevel(5, b, sheet).skills.climb).toBe(3)
    expect(withoutLevel(2, b, sheet).stats.fight).toBe(sheet.levelledStats.fight)
  })
})

describe('recruitment on the sheet', () => {
  it('adds the full Leadership skill, including class and trait bonuses', () => {
    const sheet = computeRanger(build({ classId: 'class:knight', traitIds: ['trait:insp'], recruitmentBuildPoints: 1 }), ctx, lib, testRules)
    expect(sheet.recruitment.totalRecruitmentPoints).toBe(80 + 20 + 1 + 2)
  })
})

function xpFor(level: number): number {
  let xp = 0
  for (let l = 1; l <= level; l++) {
    xp += testRules.levelling.xpBands.find((b) => l >= b.fromLevel && l <= b.toLevel)!.cost
  }
  return xp
}

describe('class extras', () => {
  it('lists class traits and resolves innate abilities by hash', () => {
    const mage: RangerClass = { ...knight, id: 'class:mage', innate: [{ nameHash: 'a2', name: 'Fallback name' }, { nameHash: 'zz', name: 'Unknown' }] }
    const lib2 = testLibrary({ classes: [mage], abilities: [{ ...ability('ability:a2'), nameHash: 'a2' }], traits: [hookedTrait('trait:hap', ['heavyArmourProficient'], { buildPoints: 0 })] })
    const sheet = computeRanger(build({ classId: 'class:mage' }), ctx, lib2, testRules)
    expect(sheet.classTraitIds).toEqual(['trait:hap'])
    expect(sheet.classAbilities.map((a) => [a.name, !!a.ability])).toEqual([
      ['ability:a2', true],
      ['Unknown', false],
    ])
  })
})

describe('level options', () => {
  it('offers the bonus first, then its alternatives', () => {
    expect(levelOptions(1, testRules)).toEqual({ bonus: 'skills', kinds: ['skills', 'buyOffLimitation'] })
    expect(levelOptions(4, testRules).kinds).toEqual(['heroic', 'trait', 'buyOffLimitation'])
    expect(levelOptions(5, testRules).bonus).toBe('skills')
  })
})

describe('class-only traits', () => {
  it('treats a free class trait as class-only unless the pack says otherwise', () => {
    expect([...lib.classOnlyTraits]).toEqual(['trait:hap'])
    const flagged = testLibrary({ traits: [hookedTrait('trait:x', [], { classOnly: true }), hookedTrait('trait:y', [], { classOnly: false, buildPoints: 0 })] })
    expect([...flagged.classOnlyTraits]).toEqual(['trait:x'])
  })

  it('warns when a ranger outside the class takes one, but not for the class itself', () => {
    const outsider = computeRanger(build({ traitIds: ['trait:hap'] }), ctx, lib, testRules)
    expect(outsider.warnings.map((w) => w.code)).toContain('traits.classOnly')
    const knightSheet = computeRanger(build({ classId: 'class:knight', levels: [{ kind: 'none' }] }), ctx, lib, testRules)
    expect(knightSheet.warnings.map((w) => w.code)).not.toContain('traits.classOnly')
  })
})

describe('poison and disease', () => {
  const clean = { poisoned: false, diseased: false, badlyWounded: false, hunger: 0 }
  it('poison limits actions but leaves stats alone', () => {
    const sheet = computeRanger(build({ conditions: { ...clean, poisoned: true } }), ctx, lib, testRules)
    expect(sheet.stats).toEqual(testRules.creation.baseStats)
    expect(sheet.warnings.map((w) => w.code)).toContain('condition.poisoned')
  })

  it('prefers a separate disease effect over the combined one', () => {
    const rules = { ...testRules, conditions: { ...testRules.conditions, diseased: { health: -1 } } }
    const sheet = computeRanger(build({ conditions: { ...clean, diseased: true } }), ctx, lib, rules)
    expect(sheet.stats.health).toBe(14)
    expect(sheet.stats.fight).toBe(1)
  })
})
