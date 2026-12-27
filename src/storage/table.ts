import { z } from 'zod'

/**
 * Table state that is not a ranger: the campaign log and the scenario being
 * played. A linked party has its own, shared by its members (see src/party).
 */

/** Set in a linked party, to tell entries of a list apart. */
const uid = z.string().optional()

export const scenarioEntrySchema = z.object({
  title: z.string(),
  xp: z.number(),
  notes: z.string().optional(),
  /** Added from the Scenario tab without XP, so later XP does not land in its row. */
  played: z.literal(true).optional(),
  /** The id of a colour scheme (see ui/themes.ts), when the player picked one. */
  color: z.string().optional(),
  uid,
})

export const campaignStateSchema = z.object({
  highestLevel: z.number().int().min(0),
  currentXp: z.number().min(0),
  scenarios: z.array(scenarioEntrySchema),
})

export const currentScenarioSchema = z.object({
  title: z.string(),
  notes: z.string(),
  enemies: z.array(z.object({ enemyId: z.string(), killed: z.number().int().min(0), uid })),
  extraXp: z.array(z.object({ label: z.string(), xp: z.number(), uid })),
  /** Set once its XP went into the campaign log, so it is not added twice. */
  addedToCampaign: z.boolean().default(false),
})

export type CampaignState = z.infer<typeof campaignStateSchema>
export type CurrentScenario = z.infer<typeof currentScenarioSchema>

export const emptyCampaign = (): CampaignState => ({ highestLevel: 0, currentXp: 0, scenarios: [] })
export const emptyScenario = (): CurrentScenario => ({ title: '', notes: '', enemies: [], extraXp: [], addedToCampaign: false })

/** The player's own rules reminders, typed in on the device. */
export const quickNotesSchema = z.array(
  z.object({ id: z.string().min(1), section: z.string(), title: z.string(), body: z.string() }),
)
export type QuickNotes = z.infer<typeof quickNotesSchema>
export const emptyQuickNotes = (): QuickNotes => []

/** Portraits the player gave enemy types, as small data URLs, keyed by the enemy's name hash. */
export const enemyPortraitsSchema = z.record(z.string(), z.string())
export type EnemyPortraits = z.infer<typeof enemyPortraitsSchema>
export const emptyEnemyPortraits = (): EnemyPortraits => ({})

/** Ranger ids in the order the player arranged them on this device. Empty until they first do. */
export const rangerOrderSchema = z.array(z.string())
export type RangerOrder = z.infer<typeof rangerOrderSchema>
export const emptyRangerOrder = (): RangerOrder => []
