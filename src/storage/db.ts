import Dexie, { type EntityTable } from 'dexie'
import type { ContentPack } from '../content/schema.ts'
import { contentPackSchema } from '../content/schema.ts'
import { rangerRecordSchema, type RangerRecord } from './rangers.ts'
import {
  campaignStateSchema,
  currentScenarioSchema,
  quickNotesSchema,
  enemyPortraitsSchema,
  type CampaignState,
  type EnemyPortraits,
  type CurrentScenario,
  type QuickNotes,
} from './table.ts'

/**
 * Local storage. Content packs never leave the device: they are built from
 * the player's own files and kept in IndexedDB.
 */

export interface StoredPack {
  id: string
  name: string
  kind: ContentPack['kind']
  importedAt: string
  pack: ContentPack
}

export class CompanionDb extends Dexie {
  packs!: EntityTable<StoredPack, 'id'>
  rangers!: EntityTable<RangerRecord, 'id'>
  /** Single records keyed by name: the campaign and the current scenario. */
  state!: EntityTable<{ id: string; value: unknown }, 'id'>

  constructor(name = 'rosd-companion') {
    super(name)
    this.version(1).stores({
      packs: 'id, kind, importedAt',
    })
    this.version(2).stores({
      packs: 'id, kind, importedAt',
      rangers: 'id, updatedAt',
    })
    this.version(3).stores({
      packs: 'id, kind, importedAt',
      rangers: 'id, updatedAt',
      state: 'id',
    })
  }
}

export const db = new CompanionDb()

/** Save a pack, replacing any earlier import with the same id. Returns it as read back from the device. */
export async function savePack(pack: ContentPack, database: CompanionDb = db): Promise<ContentPack> {
  const valid = contentPackSchema.parse(pack)
  await database.packs.put({
    id: valid.id,
    name: valid.name,
    kind: valid.kind,
    importedAt: new Date().toISOString(),
    pack: valid,
  })
  const row = await database.packs.get(valid.id)
  if (!row) throw new Error('it could not be read back from storage.')
  return row.pack
}

export async function listPacks(database: CompanionDb = db): Promise<StoredPack[]> {
  return database.packs.orderBy('importedAt').toArray()
}

export async function deletePack(id: string, database: CompanionDb = db): Promise<void> {
  await database.packs.delete(id)
}

/** Save a ranger, stamping the time it changed. */
export async function saveRanger(ranger: RangerRecord, database: CompanionDb = db): Promise<RangerRecord> {
  const valid = rangerRecordSchema.parse({ ...ranger, updatedAt: new Date().toISOString() })
  await database.rangers.put(valid)
  return valid
}

export async function listRangers(database: CompanionDb = db): Promise<RangerRecord[]> {
  return (await database.rangers.orderBy('updatedAt').reverse().toArray()).map((r) => rangerRecordSchema.parse(r))
}

export async function deleteRanger(id: string, database: CompanionDb = db): Promise<void> {
  await database.rangers.delete(id)
}

const STATE_SCHEMAS = {
  campaign: campaignStateSchema,
  currentScenario: currentScenarioSchema,
  quickNotes: quickNotesSchema,
  enemyPortraits: enemyPortraitsSchema,
}
type StateKey = keyof typeof STATE_SCHEMAS
export type StateValue = { campaign: CampaignState; currentScenario: CurrentScenario; quickNotes: QuickNotes; enemyPortraits: EnemyPortraits }

/** Read a stored state record, or undefined when missing or unreadable. */
export async function loadState<K extends StateKey>(key: K, database: CompanionDb = db): Promise<StateValue[K] | undefined> {
  const row = await database.state.get(key)
  const parsed = STATE_SCHEMAS[key].safeParse(row?.value)
  return parsed.success ? (parsed.data as StateValue[K]) : undefined
}

export async function saveState<K extends StateKey>(key: K, value: StateValue[K], database: CompanionDb = db): Promise<void> {
  await database.state.put({ id: key, value: STATE_SCHEMAS[key].parse(value) })
}
