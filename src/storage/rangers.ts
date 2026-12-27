import { z } from 'zod'
import { emptyBuild, type RangerBuild } from '../engine/ranger.ts'
import type { CompanionState } from '../engine/companion.ts'
import { IMPROVABLE_STATS, SKILL_KEYS, STAT_KEYS } from '../engine/types.ts'

/**
 * A saved ranger: the player's choices plus what changes at the table.
 * Content is referenced by id only, so a ranger file carries no book text
 * and can be shared with a player who imported the same books.
 */

/**
 * Rangers saved before poison and disease were split had one flag; its stat
 * effect was the disease one, so it becomes "diseased".
 */
export function upgradeConditions(c: unknown): unknown {
  if (!c || typeof c !== 'object' || !('poisonedOrDiseased' in c)) return c
  const { poisonedOrDiseased, ...rest } = c as Record<string, unknown>
  return { poisoned: false, diseased: !!poisonedOrDiseased, ...rest }
}

const skills = z.partialRecord(z.enum(SKILL_KEYS), z.number())

const levelChoice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('skills'), skills }),
  z.object({ kind: z.literal('stats'), stat: z.enum(IMPROVABLE_STATS) }),
  z.object({ kind: z.literal('recruitment') }),
  z.object({ kind: z.literal('heroic'), abilityId: z.string() }),
  z.object({ kind: z.literal('trait'), traitId: z.string() }),
  z.object({ kind: z.literal('buyOffLimitation'), limitationId: z.string() }),
  z.object({ kind: z.literal('none') }),
])

export const buildSchema = z.object({
  name: z.string(),
  startingLevel: z.number().int().min(0),
  classId: z.string().optional(),
  statBuildPoints: z.partialRecord(z.enum(IMPROVABLE_STATS), z.number()),
  skillPoints: skills,
  abilityIds: z.array(z.string()),
  traitIds: z.array(z.string()),
  limitationIds: z.array(z.string()),
  recruitmentBuildPoints: z.number(),
  items: z.array(z.string()),
  favouredWeaponId: z.string().optional(),
  favouredEquipmentId: z.string().optional(),
  knivesInBelt: z.number().int().min(0),
  scrollsInBag: z.number().int().min(0),
  spellbookOpenSlot: z.boolean().optional(),
  savedSpellId: z.string().optional(),
  ringSpellIds: z.array(z.string()).optional(),
  openSpellId: z.string().optional(),
  injuries: z.array(z.string()),
  conditions: z.preprocess(
    upgradeConditions,
    z.object({
      poisoned: z.boolean(),
      diseased: z.boolean(),
      badlyWounded: z.boolean(),
      hunger: z.number().int().min(0),
    }),
  ),
  levels: z.array(levelChoice),
})

export const companionStateSchema = z.object({
  /** Set in a linked party, to tell entries of a list apart. */
  uid: z.string().optional(),
  name: z.string(),
  companionId: z.string(),
  injuries: z.array(z.string()),
  diseased: z.boolean(),
  poisoned: z.boolean().default(false),
  badlyWounded: z.boolean(),
  hunger: z.number().int().min(0),
  /** Manual stat adjustments, on top of progression rewards. */
  progression: z.partialRecord(z.enum(STAT_KEYS), z.number()),
  /** Progression points earned so far. */
  progressionPoints: z.number().int().min(0).default(0),
  /** Choices for progression rewards, by the table row's points: a stat, skill or ability id. */
  progressionChoices: z.record(z.string(), z.string()).default({}),
  /** The companion's gear. Missing until first edited: then it starts from the companion's listed gear. */
  gear: z.array(z.object({ name: z.string(), itemId: z.string().optional() })).optional(),
  knivesInBelt: z.number().int().min(0).optional(),
  scrollsInBag: z.number().int().min(0).optional(),
  /** The spell saved in the companion's spellbook. */
  savedSpellId: z.string().optional(),
  ringSpellIds: z.array(z.string()).optional(),
  /** The skill the player raised when the companion joined. */
  startingSkill: z.enum(SKILL_KEYS).optional(),
  /** Uses spent per gear entry, by position. */
  usesSpent: z.array(z.number().int().min(0)).default([]),
  /** The companion's traits (itemId holds the trait id). Missing until first edited. */
  traits: z.array(z.object({ name: z.string(), itemId: z.string().optional() })).optional(),
  /** Abilities and spells the player added, by id. */
  extraAbilities: z.array(z.string()).default([]),
  /** Abilities and spells used in the current scenario, by card key. */
  usedAbilities: z.array(z.string()).default([]),
  hardy: z.boolean(),
  /** Health lost in the current scenario. */
  wounds: z.number().int().min(0).default(0),
  /** A small picture as a data URL, chosen by the player. */
  portrait: z.string().optional(),
  /** Colour scheme id; the ranger's when missing. */
  theme: z.string().optional(),
})

export const playStateSchema = z.object({
  /** Health lost in the current scenario. */
  wounds: z.number().int().min(0).default(0),
  /** Uses spent per item, by slot position. */
  usesSpent: z.array(z.number().int().min(0)).default([]),
  notes: z.string().default(''),
  /** Abilities and spells used in the current scenario, by sheet key. */
  usedAbilities: z.array(z.string()).default([]),
})

export const rangerRecordSchema = z.object({
  id: z.string().min(1),
  build: buildSchema,
  /** Players in the party, for recruitment points. */
  players: z.number().int().min(1),
  /**
   * The ranger's XP on top of the starting level, as it was before the ranger
   * followed a campaign log. Only read while `otherXp` is missing.
   */
  campaignXp: z.number().min(0),
  /** XP this ranger has beyond the campaign log; negative when it missed some. Set by `settleXp`. */
  otherXp: z.number().optional(),
  companions: z.array(companionStateSchema).default([]),
  play: playStateSchema.default({ wounds: 0, usesSpent: [], notes: '', usedAbilities: [] }),
  /** A small picture as a data URL, chosen by the player. */
  portrait: z.string().optional(),
  /** Colour scheme id (see ui/themes.ts). */
  theme: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type RangerRecord = z.infer<typeof rangerRecordSchema>
export type CompanionRecord = z.infer<typeof companionStateSchema>
export type PlayState = z.infer<typeof playStateSchema>

// The stored shapes must stay assignable to the engine's.
const _buildCheck: (b: z.infer<typeof buildSchema>) => RangerBuild = (b) => b
const _companionCheck: (c: CompanionRecord) => CompanionState = (c) => c
void _buildCheck
void _companionCheck

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function newRanger(name: string, players = 1): RangerRecord {
  const now = new Date().toISOString()
  return {
    id: newId(),
    build: emptyBuild(name),
    players,
    campaignXp: 0,
    companions: [],
    play: { wounds: 0, usesSpent: [], notes: '', usedAbilities: [] },
    createdAt: now,
    updatedAt: now,
  }
}

export function newCompanion(companionId: string, name: string): CompanionRecord {
  return {
    name,
    companionId,
    injuries: [],
    diseased: false,
    poisoned: false,
    badlyWounded: false,
    hunger: 0,
    progression: {},
    progressionPoints: 0,
    progressionChoices: {},
    usesSpent: [],
    extraAbilities: [],
    usedAbilities: [],
    hardy: false,
    wounds: 0,
  }
}

/**
 * XP on top of the starting level: everything the campaign log earned, plus
 * the ranger's own. A ranger not settled yet may have part of the log counted
 * in its own number already, so it has the larger of the two.
 */
export function rangerXp(r: RangerRecord, logXp: number): number {
  return r.otherXp === undefined ? Math.max(r.campaignXp, logXp) : Math.max(0, logXp + r.otherXp)
}

/** Make a ranger follow the campaign log from now on, without losing XP it already had. */
export function settleXp(r: RangerRecord, logXp: number): RangerRecord {
  return r.otherXp === undefined ? { ...r, otherXp: rangerXp(r, logXp) - logXp } : r
}

/** The ranger with its XP written out, to go where another campaign log applies. */
export function detachXp(r: RangerRecord, logXp: number): RangerRecord {
  return { ...r, campaignXp: rangerXp(r, logXp), otherXp: undefined }
}

const FILE_FORMAT = 'rosd-companion/ranger@1'

export function rangerToJson(r: RangerRecord): string {
  return JSON.stringify({ format: FILE_FORMAT, ranger: r }, null, 2)
}

/** Read a ranger file. The import gets a fresh id so it never overwrites a ranger by accident. */
export function parseRangerJson(text: string): RangerRecord {
  const data = JSON.parse(text)
  if (data?.format !== FILE_FORMAT) throw new Error('Not a ranger file.')
  const r = rangerRecordSchema.parse(data.ranger)
  const now = new Date().toISOString()
  return { ...r, id: newId(), createdAt: now, updatedAt: now }
}
