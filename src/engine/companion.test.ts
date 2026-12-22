import { describe, expect, it } from 'vitest'
import { hookedItem, hookedTrait, testLibrary, testRules } from '../test/fixtures.ts'
import type { CompanionSheet, CompanionState } from './companion.ts'
import { companionBudget, computeCompanion } from './companion.ts'

const source = { pack: 'test' }

const sheet = (cost: number | null): CompanionSheet => ({
  name: 'x',
  companion: undefined,
  stats: {},
  skills: {},
  abilities: [],
  spellNotes: [],
  traits: [],
  traitList: [],
  progression: { steps: [], next: undefined },
  gear: [],
  recruitmentCost: cost,
  warnings: [],
})

describe('companion budget', () => {
  it('subtracts recruitment costs from the total', () => {
    const b = companionBudget([sheet(20), sheet(15), sheet(null)], 50, 3)
    expect(b.spent).toBe(35)
    expect(b.remaining).toBe(15)
    expect(b.warnings).toEqual([])
  })

  it('warns when over budget or over the companion limit', () => {
    const b = companionBudget([sheet(30), sheet(30)], 50, 1)
    expect(b.remaining).toBe(-10)
    expect(b.warnings.map((w) => w.code)).toEqual(['companions.overspent', 'companions.tooMany'])
  })
})

describe('companion progression and gear', () => {
  const companion = {
    id: 'companion:a',
    name: 'Lamp Bearer',
    nameHash: 'a',
    hooks: [],
    source,
    stats: { move: 6, fight: 2, shoot: 0, armour: 10, will: 2, health: 10 },
    traitsAndSkills: 'Climb +2, Read Runes +5',
    gear: 'Lantern, Brass Gizmo, Rope',
    recruitmentCost: 20,
  }
  const lib = testLibrary({
    companions: [companion],
    items: [hookedItem('item:lantern', [], { name: 'Lantern' }), hookedItem('item:rope', [], { name: 'Rope' })],
    abilities: [{ id: 'ability:x', name: 'Swift Step', nameHash: 'x', hooks: [], source, isSpell: false, classOnly: false, rare: false }],
  })
  const rules = {
    ...testRules,
    companionProgression: [
      { points: 3, reward: 'health' as const, amount: 1 },
      { points: 6, reward: 'fightOrShoot' as const, amount: 1 },
      { points: 9, reward: 'skill' as const, amount: 4, max: 8 },
      { points: 12, reward: 'heroicAbility' as const, amount: 1 },
    ],
  }
  const state = (extra: Partial<CompanionState>): CompanionState => ({
    name: '',
    companionId: 'companion:a',
    injuries: [],
    diseased: false,
    badlyWounded: false,
    hunger: 0,
    progression: {},
    hardy: false,
    ...extra,
  })

  it('applies fixed rewards and asks for choices', () => {
    const s = computeCompanion(state({ progressionPoints: 7 }), lib, rules)
    expect(s.stats.health).toBe(11)
    expect(s.progression.steps.map((x) => x.pending)).toEqual([false, true, false, false])
    expect(s.progression.next).toBe(9)
    expect(s.warnings.map((w) => w.code)).toEqual(['companion.progressionChoice'])
  })

  it('applies chosen stat, skill (capped) and ability rewards', () => {
    const s = computeCompanion(
      state({ progressionPoints: 12, progressionChoices: { '6': 'shoot', '9': 'readRunes', '12': 'ability:x' } }),
      lib,
      rules,
    )
    expect(s.stats.shoot).toBe(1)
    expect(s.skills).toEqual({ climb: 2, readRunes: 8 })
    expect(s.abilities.map((a) => [a.name, a.from])).toEqual([['Swift Step', 'progression']])
    expect(s.warnings).toEqual([])
  })

  it('starts gear from the listing and matches library items', () => {
    const s = computeCompanion(state({}), lib, rules)
    expect(s.gear).toEqual([{ name: 'Lantern', itemId: 'item:lantern' }, { name: 'Brass Gizmo', itemId: undefined }, { name: 'Rope', itemId: 'item:rope' }])
    expect(computeCompanion(state({ gear: [{ name: 'Rope' }] }), lib, rules).gear).toEqual([{ name: 'Rope' }])
  })

  it('reads traits and listed spells, and derives hardship from a trait', () => {
    const hard = hookedTrait('trait:hard', ['endureHardship'], { name: 'Tough Going' })
    const lib2 = testLibrary({
      companions: [{ ...companion, traitsAndSkills: 'Night Eyes, Climb +2, Tough Going', spells: 'Swift Step x2, choose one more' }],
      traits: [hard],
      abilities: [{ id: 'ability:x', name: 'Swift Step', nameHash: 'x', hooks: [], source, isSpell: true, classOnly: false, rare: false }],
    })
    const s = computeCompanion(state({ hunger: 1 }), lib2, rules)
    expect(s.traits.map((t) => [t.name, t.trait?.id])).toEqual([['Night Eyes', undefined], ['Tough Going', 'trait:hard']])
    expect(s.abilities.map((a) => a.key)).toEqual(['listed:ability:x#0', 'listed:ability:x#1'])
    expect(s.spellNotes).toEqual(['choose one more'])
    expect(s.stats.health).toBe(10 - rules.conditions.hungerHealthPerLevelHardy)
    const plain = computeCompanion(state({ hunger: 1, traits: [] }), lib2, rules)
    expect(plain.stats.health).toBe(10 - rules.conditions.hungerHealthPerLevel)
  })

  it('carries an old hardship flag over as the trait', () => {
    const hard = hookedTrait('trait:hard', ['endureHardship'], { name: 'Tough Going' })
    const lib2 = testLibrary({ companions: [companion], traits: [hard] })
    expect(computeCompanion(state({ hardy: true }), lib2, rules).traits.map((t) => t.name)).toEqual(['Tough Going'])
  })
})
