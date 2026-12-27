import { z } from 'zod'
import { contentPackSchema } from '../content/schema.ts'
import { db, listPacks, listRangers, loadState, saveState, type CompanionDb, type StateValue } from './db.ts'
import { earnedXp } from '../engine/campaign.ts'
import { detachXp, rangerRecordSchema } from './rangers.ts'
import {
  campaignStateSchema,
  currentScenarioSchema,
  emptyCampaign,
  emptyEnemyPortraits,
  emptyQuickNotes,
  emptyRangerOrder,
  emptyScenario,
  enemyPortraitsSchema,
  quickNotesSchema,
  rangerOrderSchema,
} from './table.ts'

/**
 * Everything a player has on this device in one file, to move to another device
 * or web address. A linked party is left out: its invite link brings it back.
 */

const FILE_FORMAT = 'rosd-companion/backup@1'

const backupSchema = z.object({
  format: z.literal(FILE_FORMAT),
  createdAt: z.string(),
  packs: z.array(z.object({ importedAt: z.string(), pack: contentPackSchema })),
  rangers: z.array(rangerRecordSchema),
  state: z.object({
    campaign: campaignStateSchema.optional(),
    currentScenario: currentScenarioSchema.optional(),
    quickNotes: quickNotesSchema.optional(),
    enemyPortraits: enemyPortraitsSchema.optional(),
    rangerOrder: rangerOrderSchema.optional(),
  }),
})

const EMPTY: { [K in keyof StateValue]: () => StateValue[K] } = {
  campaign: emptyCampaign,
  currentScenario: emptyScenario,
  quickNotes: emptyQuickNotes,
  enemyPortraits: emptyEnemyPortraits,
  rangerOrder: emptyRangerOrder,
}
type StateKey = keyof StateValue
const STATE_KEYS = Object.keys(EMPTY) as StateKey[]

export interface RestoreResult {
  packs: number
  rangers: number
  state: StateKey[]
  /** Parts of the backup left out because this device already has its own. */
  kept: number
}

export async function backupToJson(database: CompanionDb = db): Promise<string> {
  const state: Partial<Record<StateKey, unknown>> = {}
  for (const key of STATE_KEYS) state[key] = await loadState(key, database)
  return JSON.stringify({
    format: FILE_FORMAT,
    createdAt: new Date().toISOString(),
    packs: (await listPacks(database)).map(({ importedAt, pack }) => ({ importedAt, pack })),
    rangers: await listRangers(database),
    state,
  })
}

/** Add what a backup holds. Nothing already on this device is replaced. */
export async function restoreBackup(text: string, database: CompanionDb = db): Promise<RestoreResult> {
  const data: unknown = JSON.parse(text)
  if ((data as { format?: unknown } | null)?.format !== FILE_FORMAT) throw new Error('Not a full backup file.')
  const backup = backupSchema.parse(data)
  return database.transaction('rw', database.packs, database.rangers, database.state, async () => {
    const result: RestoreResult = { packs: 0, rangers: 0, state: [], kept: 0 }
    for (const { importedAt, pack } of backup.packs) {
      if (await database.packs.get(pack.id)) {
        result.kept++
        continue
      }
      await database.packs.put({ id: pack.id, name: pack.name, kind: pack.kind, importedAt, pack })
      result.packs++
    }
    const restore = async <K extends StateKey>(key: K) => {
      const value = backup.state[key] as StateValue[K] | undefined
      const empty = JSON.stringify(EMPTY[key]())
      if (!value || JSON.stringify(value) === empty) return
      const own = await loadState(key, database)
      if (own && JSON.stringify(own) !== empty) {
        result.kept++
        return
      }
      await saveState(key, value, database)
      result.state.push(key)
    }
    for (const key of STATE_KEYS) await restore(key)
    // Next to another campaign log, the rangers keep the XP they had with theirs.
    const logXp = earnedXp(backup.state.campaign ?? emptyCampaign())
    const sameLog = result.state.includes('campaign')
    for (const ranger of backup.rangers) {
      if (await database.rangers.get(ranger.id)) {
        result.kept++
        continue
      }
      await database.rangers.put(sameLog ? ranger : detachXp(ranger, logXp))
      result.rangers++
    }
    return result
  })
}
