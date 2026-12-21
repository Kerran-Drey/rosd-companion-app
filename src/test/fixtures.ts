import type { RulesTables } from '../engine/rules.ts'
import { buildLibrary, type Library } from '../content/library.ts'
import { hookHash, type HookId } from '../content/hooks.ts'
import type { ContentPack, Item, Trait } from '../content/schema.ts'

/**
 * Made-up rules tables for unit tests. The numbers are deliberately not the
 * rulebook's, so the tests exercise the logic without copying the book.
 * Tests against the real numbers live in tests/private and need the
 * player's own files.
 */
export const testRules: RulesTables = {
  source: 'unit-test numbers',
  creation: {
    buildPoints: 12,
    baseStats: { move: 5, fight: 1, shoot: 1, armour: 9, will: 3, health: 15 },
    maxStatBuildPoints: 2,
    maxBuildPointsPerStat: 1,
    statIncreasePerBuildPoint: 1,
    skillPointsPerBuildPoint: 4,
    maxHeroicBuildPoints: 3,
    heroicCost: 1,
    maxTraitBuildPoints: 1.5,
    limitationRefund: { major: 1, minor: 0.5 },
    maxMajorLimitations: 1,
    maxLimitations: 2,
    baseRecruitmentPoints: 80,
    recruitmentPointsPerBuildPoint: 20,
    maxRecruitmentBuildPoints: 2,
  },
  levelling: {
    xpBands: [
      { fromLevel: 1, toLevel: 3, cost: 10 },
      { fromLevel: 4, toLevel: 6, cost: 20 },
      { fromLevel: 7, toLevel: 8, cost: 50 },
    ],
    bonusCycle: ['skills', 'stats', 'recruitment', 'heroic'],
    skillPointsPerLevel: 3,
    maxSkillIncreasePerLevel: 1,
    recruitmentPointsPerLevel: 5,
    statCaps: { move: 6, fight: 3, health: 17 },
  },
  recruitment: {
    byPlayers: [
      { players: 1, multiplier: 1, flat: 0, maxCompanions: 5 },
      { players: 2, multiplier: 0.5, flat: -5, maxCompanions: 2 },
      { players: 3, multiplier: 0.25, flat: 0, maxCompanions: 1 },
    ],
  },
  itemSlots: {
    baseSlots: 5,
    minSlots: 3,
    maxSlots: 8,
    firstThrowingKnifeFree: true,
    throwingKnivesPerSlotForMaster: 2,
    scrollsPerSlotForScrollmaster: 3,
  },
  itemEffects: {
    heavyArmour: { armour: 3, move: -2 },
    lightArmour: { armour: 1 },
    shield: { armour: 1 },
    twoHandedWeapon: { fightDamage: 3 },
    staff: { fightDamage: -1 },
    crossbow: { shootDamage: 1 },
  },
  twoWeaponFighterDamage: 1,
  injuryEffects: {
    smashedLeg: { move: -1 },
    crushedArm: { fight: -1 },
    lostToes: { move: -0.5 },
  },
  traitSkillBonuses: {
    inspirational: { leadership: 2 },
  },
  conditions: {
    poisonedOrDiseased: { fight: -1, shoot: -1, will: -1, health: -2 },
    companionDiseased: { fight: -1, shoot: -1, will: -1 },
    badlyWounded: { health: -4 },
    hungerHealthPerLevel: 3,
    hungerHealthPerLevelHardy: 1,
  },
}

const source = { pack: 'test' }

/** A test entry that carries a rule hook, as the importer would attach it. */
export function hookedItem(id: string, hooks: HookId[], extra: Partial<Item> = {}): Item {
  return {
    id,
    name: id,
    nameHash: hooks[0] ? hookHash(hooks[0]) : id,
    baseHash: hooks[0] ? hookHash(hooks[0]) : id,
    hooks,
    source,
    kind: 'basic',
    utility: false,
    slotModifier: 0,
    ...extra,
  }
}

export function hookedTrait(id: string, hooks: HookId[], extra: Partial<Trait> = {}): Trait {
  return {
    id,
    name: id,
    nameHash: hooks[0] ? hookHash(hooks[0]) : id,
    hooks,
    source,
    buildPoints: 0.5,
    slotModifier: 0,
    ...extra,
  }
}

export function testPack(partial: Partial<ContentPack>): ContentPack {
  return {
    format: 'rosd-companion/content-pack@1',
    id: 'test',
    name: 'test',
    kind: 'personal',
    createdAt: '2026-01-01T00:00:00.000Z',
    items: [],
    abilities: [],
    traits: [],
    limitations: [],
    classes: [],
    injuries: [],
    companions: [],
    enemies: [],
    quickRules: [],
    ...partial,
  }
}

export function testLibrary(partial: Partial<ContentPack>): Library {
  return buildLibrary([testPack(partial)])
}
