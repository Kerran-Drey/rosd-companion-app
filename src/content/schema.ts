import { z } from 'zod'
import { rulesPatchSchema, rulesTablesSchema } from '../engine/rules.ts'
import { SKILL_KEYS } from '../engine/types.ts'

/**
 * Typed content tables. Every entry has a stable id built from its table and
 * name hash, so party documents can refer to content by id without carrying
 * book text, and two devices that imported the same book agree on ids.
 */

const skillKey = z.enum(SKILL_KEYS)

export const sourceSchema = z.object({
  /** Content pack the entry came from. */
  pack: z.string(),
  /** Book page, when known. */
  page: z.number().int().optional(),
})

const baseEntry = {
  id: z.string().min(1),
  name: z.string().min(1),
  /** Hash of the normalized name. */
  nameHash: z.string().min(1),
  description: z.string().optional(),
  hooks: z.array(z.string()).default([]),
  source: sourceSchema,
}

export const itemKindSchema = z.enum([
  'basic',
  'magicalEquipment',
  'magicItem',
  'potion',
  'herb',
  'magicWeapon',
  'rare',
  'scroll',
])

export const itemSchema = z.object({
  ...baseEntry,
  /** Hash of the base kind (text before a comma), for magic weapon variants. */
  baseHash: z.string().min(1),
  kind: itemKindSchema,
  utility: z.boolean().default(false),
  /** Change to the number of open item slots while carried. */
  slotModifier: z.number().default(0),
  maxUses: z.number().int().positive().optional(),
})

export const abilitySchema = z.object({
  ...baseEntry,
  isSpell: z.boolean(),
  /** Only available to a class, or through a rare-ability trait. */
  classOnly: z.boolean().default(false),
  rare: z.boolean().default(false),
})

export const traitSchema = z.object({
  ...baseEntry,
  buildPoints: z.number().min(0),
  /**
   * Only a member of a class that has this trait can have it. When a pack
   * does not say, a class trait that costs no build points counts as class-only
   * (see library.ts).
   */
  classOnly: z.boolean().optional(),
  slotModifier: z.number().default(0),
})

export const limitationSchema = z.object({
  ...baseEntry,
  severity: z.enum(['major', 'minor', 'class']),
  /** Build points refunded when taken. */
  refund: z.number().min(0),
})

const classFeature = z.object({
  /** Hash of the feature's normalized name. */
  nameHash: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  /** Id of the matching entry in another table, once resolved. */
  ref: z.string().optional(),
})

export const classSchema = z.object({
  ...baseEntry,
  abbreviation: z.string().optional(),
  buildPoints: z.number(),
  /** Base recruitment points, when the class starts with another number than a ranger. */
  recruitmentPoints: z.number().optional(),
  stats: z.object({
    move: z.number(),
    fight: z.number(),
    shoot: z.number(),
    armour: z.number(),
    will: z.number(),
    health: z.number(),
  }),
  skills: z.partialRecord(skillKey, z.number()),
  traits: z.array(classFeature),
  limitations: z.array(classFeature),
  /** Innate spells and abilities, as ability name hashes. */
  innate: z.array(classFeature),
})

export const injurySchema = z.object({ ...baseEntry })

/** A stat that may be missing in a stat line, shown as "-" in the book. */
const statValue = z.number().nullable()

const statLine = z.object({
  move: statValue,
  fight: statValue,
  shoot: statValue,
  armour: statValue,
  will: statValue,
  health: statValue,
})

export const companionSchema = z.object({
  ...baseEntry,
  stats: statLine,
  traitsAndSkills: z.string().optional(),
  gear: z.string().optional(),
  spells: z.string().optional(),
  recruitmentCost: z.number().nullable(),
})

export const enemySchema = z.object({
  ...baseEntry,
  stats: statLine,
  notes: z.string().optional(),
  xp: z.number().nullable(),
})

/**
 * A short rules reminder for the table, written or imported by the player.
 * Not part of TABLES: rules notes are shown, never looked up by the engine.
 */
export const quickRuleSchema = z.object({
  id: z.string().min(1),
  /** Heading it is grouped under, such as a phase of the turn. */
  section: z.string().default(''),
  title: z.string().min(1),
  body: z.string().default(''),
  /** Cells of a reference table, row by row, when the rule is a table. */
  rows: z.array(z.array(z.string())).optional(),
  source: sourceSchema,
})

export const TABLES = [
  'items',
  'abilities',
  'traits',
  'limitations',
  'classes',
  'injuries',
  'companions',
  'enemies',
] as const
export type TableName = (typeof TABLES)[number]

export const ENTRY_SCHEMAS = {
  items: itemSchema,
  abilities: abilitySchema,
  traits: traitSchema,
  limitations: limitationSchema,
  classes: classSchema,
  injuries: injurySchema,
  companions: companionSchema,
  enemies: enemySchema,
} satisfies Record<TableName, z.ZodType>

export const contentPackSchema = z.object({
  format: z.literal('rosd-companion/content-pack@1'),
  id: z.string().min(1),
  name: z.string().min(1),
  /** builtin: ships with the app; personal: made by the player from their own files. */
  kind: z.enum(['builtin', 'personal', 'pdf']),
  createdAt: z.string(),
  items: z.array(itemSchema).default([]),
  abilities: z.array(abilitySchema).default([]),
  traits: z.array(traitSchema).default([]),
  limitations: z.array(limitationSchema).default([]),
  classes: z.array(classSchema).default([]),
  injuries: z.array(injurySchema).default([]),
  companions: z.array(companionSchema).default([]),
  enemies: z.array(enemySchema).default([]),
  quickRules: z.array(quickRuleSchema).default([]),
  rules: rulesTablesSchema.optional(),
  /** Numbers a supplement adds to the main rulebook's tables. */
  rulesPatch: rulesPatchSchema.optional(),
})

export type Item = z.infer<typeof itemSchema>
export type Ability = z.infer<typeof abilitySchema>
export type Trait = z.infer<typeof traitSchema>
export type Limitation = z.infer<typeof limitationSchema>
export type RangerClass = z.infer<typeof classSchema>
export type ClassFeature = z.infer<typeof classFeature>
export type Injury = z.infer<typeof injurySchema>
export type Companion = z.infer<typeof companionSchema>
export type Enemy = z.infer<typeof enemySchema>
export type QuickRule = z.infer<typeof quickRuleSchema>
export type ContentPack = z.infer<typeof contentPackSchema>
export type ContentPackInput = z.input<typeof contentPackSchema>
export type ItemKind = z.infer<typeof itemKindSchema>
