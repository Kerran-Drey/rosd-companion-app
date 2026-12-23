import { z } from 'zod'

/**
 * Table state that is not a ranger: the campaign log and the scenario being
 * played. One of each per device for now; linked parties come later.
 */

export const scenarioEntrySchema = z.object({
  title: z.string(),
  xp: z.number(),
  notes: z.string().optional(),
})

export const campaignStateSchema = z.object({
  highestLevel: z.number().int().min(0),
  currentXp: z.number().min(0),
  scenarios: z.array(scenarioEntrySchema),
})

export const currentScenarioSchema = z.object({
  title: z.string(),
  notes: z.string(),
  enemies: z.array(z.object({ enemyId: z.string(), killed: z.number().int().min(0) })),
  extraXp: z.array(z.object({ label: z.string(), xp: z.number() })),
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
