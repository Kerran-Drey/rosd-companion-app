import { z } from 'zod'
import { IMPROVABLE_STATS, SKILL_KEYS, STAT_KEYS } from './types.ts'

/**
 * The numeric rule tables the engine needs.
 *
 * None of these numbers ship with the app. They are read from the player's
 * own rulebook (for now through a content pack file, later by the PDF
 * importer), so the engine only holds the logic that combines them.
 */

const statKey = z.enum(STAT_KEYS)
const improvableStat = z.enum(IMPROVABLE_STATS)
const skillKey = z.enum(SKILL_KEYS)

const statsSchema = z.object({
  move: z.number(),
  fight: z.number(),
  shoot: z.number(),
  armour: z.number(),
  will: z.number(),
  health: z.number(),
})

const statDelta = z.partialRecord(statKey, z.number())
const skillDelta = z.partialRecord(skillKey, z.number())

/** Hook ids (see content/hooks.ts) that an effect is attached to. */
const hookId = z.string().min(1)

export const xpBandSchema = z.object({
  /** First level of the band, inclusive. */
  fromLevel: z.number().int().min(1),
  /** Last level of the band, inclusive. */
  toLevel: z.number().int().min(1),
  /** XP needed to gain each level in the band. */
  cost: z.number().positive(),
})

export const levelBonusSchema = z.enum(['skills', 'stats', 'recruitment', 'heroic'])
export type LevelBonus = z.infer<typeof levelBonusSchema>

export const playerCountRowSchema = z.object({
  players: z.number().int().min(1),
  /** Multiplier applied to base RP plus RP bought with build points. */
  multiplier: z.number().min(0),
  /** Flat RP added after the multiplier (negative for a reduction). */
  flat: z.number(),
  maxCompanions: z.number().int().min(0),
})

export const itemEffectSchema = z.object({
  armour: z.number().optional(),
  move: z.number().optional(),
  /** Damage modifier on hand-to-hand attacks, shown as (+Nd). */
  fightDamage: z.number().optional(),
  /** Damage modifier on shooting attacks. */
  shootDamage: z.number().optional(),
})

/**
 * One row of the companion progression table: the reward a companion gets
 * once it has this many progression points. `fightOrShoot`, `skill` and
 * `heroicAbility` are choices the player makes; the rest apply by themselves.
 */
export const companionProgressionRowSchema = z.object({
  points: z.number().int().positive(),
  reward: z.enum(['move', 'fight', 'shoot', 'armour', 'will', 'health', 'fightOrShoot', 'skill', 'heroicAbility']),
  /** Size of a stat or skill gain. */
  amount: z.number().default(1),
  /** Highest a skill may reach through progression. */
  max: z.number().optional(),
})

export const rulesTablesSchema = z.object({
  /** Free text such as the book and printing the numbers came from. */
  source: z.string().optional(),
  creation: z.object({
    buildPoints: z.number(),
    baseStats: statsSchema,
    maxStatBuildPoints: z.number(),
    maxBuildPointsPerStat: z.number(),
    statIncreasePerBuildPoint: z.number(),
    skillPointsPerBuildPoint: z.number().positive(),
    maxHeroicBuildPoints: z.number(),
    heroicCost: z.number(),
    maxTraitBuildPoints: z.number(),
    limitationRefund: z.object({ major: z.number(), minor: z.number() }),
    maxMajorLimitations: z.number().int(),
    maxLimitations: z.number().int(),
    baseRecruitmentPoints: z.number(),
    recruitmentPointsPerBuildPoint: z.number(),
    maxRecruitmentBuildPoints: z.number(),
  }),
  levelling: z.object({
    xpBands: z.array(xpBandSchema).min(1),
    /** Bonus for level 1, 2, 3 ... repeating. */
    bonusCycle: z.array(levelBonusSchema).min(1),
    skillPointsPerLevel: z.number(),
    maxSkillIncreasePerLevel: z.number(),
    recruitmentPointsPerLevel: z.number(),
    /** Highest value a stat can be raised to by levelling. */
    statCaps: z.partialRecord(improvableStat, z.number()),
  }),
  recruitment: z.object({
    byPlayers: z.array(playerCountRowSchema).min(1),
  }),
  itemSlots: z.object({
    baseSlots: z.number().int(),
    minSlots: z.number().int(),
    maxSlots: z.number().int(),
    /** The first loose throwing knife does not take a slot. */
    firstThrowingKnifeFree: z.boolean(),
    /** The free first throwing knife can be a dagger instead. */
    firstDaggerFree: z.boolean().optional(),
    /** Knives a throwing knife master fits in one slot. */
    throwingKnivesPerSlotForMaster: z.number().int().positive(),
    /** Scrolls a scrollmaster fits in one slot. */
    scrollsPerSlotForScrollmaster: z.number().int().positive(),
  }),
  /** Effects of base item kinds, keyed by hook id. */
  itemEffects: z.record(hookId, itemEffectSchema),
  /** Extra damage for a two-weapon fighter carrying two weapons. */
  twoWeaponFighterDamage: z.number(),
  /** Permanent injury penalties, keyed by hook id. */
  injuryEffects: z.record(hookId, statDelta),
  /** Skill bonuses granted by traits, keyed by hook id. */
  traitSkillBonuses: z.record(hookId, skillDelta),
  /** Companion progression table, optional in older rules files. */
  companionProgression: z.array(companionProgressionRowSchema).optional(),
  conditions: z.object({
    /** Older rules files: one entry for both conditions, used as the disease effect. */
    poisonedOrDiseased: statDelta.optional(),
    /** Stat effect of disease. */
    diseased: statDelta.optional(),
    /** Stat effect of poison, if any (the rule itself limits actions). */
    poisoned: statDelta.optional(),
    /** A diseased companion (the sheet tracked this separately from the ranger). */
    companionDiseased: statDelta,
    badlyWounded: statDelta,
    /** Health lost per hunger level. */
    hungerHealthPerLevel: z.number(),
    /** Health lost per hunger level with the hardship trait. */
    hungerHealthPerLevelHardy: z.number(),
  }),
})

/** The part of the rules tables that a supplement can add or replace. */
export const rulesPatchSchema = z.object({
  creation: rulesTablesSchema.shape.creation.partial().optional(),
  itemSlots: rulesTablesSchema.shape.itemSlots.partial().optional(),
  twoWeaponFighterDamage: z.number().optional(),
  traitSkillBonuses: rulesTablesSchema.shape.traitSkillBonuses.optional(),
  conditions: rulesTablesSchema.shape.conditions.partial().optional(),
})
export type RulesPatch = z.infer<typeof rulesPatchSchema>

export type RulesTables = z.infer<typeof rulesTablesSchema>
export type CompanionProgressionRow = z.infer<typeof companionProgressionRowSchema>
export type XpBand = z.infer<typeof xpBandSchema>
export type PlayerCountRow = z.infer<typeof playerCountRowSchema>
export type ItemEffect = z.infer<typeof itemEffectSchema>
export type StatDelta = Partial<Record<(typeof STAT_KEYS)[number], number>>

export function parseRules(input: unknown): RulesTables {
  const rules = rulesTablesSchema.parse(input)
  checkBands(rules.levelling.xpBands)
  return rules
}

/** XP bands must start at level 1 and be contiguous. */
function checkBands(bands: XpBand[]): void {
  const sorted = [...bands].sort((a, b) => a.fromLevel - b.fromLevel)
  let next = 1
  for (const band of sorted) {
    if (band.fromLevel !== next || band.toLevel < band.fromLevel) {
      throw new Error(`XP bands must be contiguous from level 1; problem at level ${band.fromLevel}`)
    }
    next = band.toLevel + 1
  }
}

export function applyRulesPatch(rules: RulesTables, patch: RulesPatch): RulesTables {
  return {
    ...rules,
    creation: { ...rules.creation, ...patch.creation },
    itemSlots: { ...rules.itemSlots, ...patch.itemSlots },
    twoWeaponFighterDamage: patch.twoWeaponFighterDamage ?? rules.twoWeaponFighterDamage,
    traitSkillBonuses: { ...rules.traitSkillBonuses, ...patch.traitSkillBonuses },
    conditions: { ...rules.conditions, ...patch.conditions },
  }
}
