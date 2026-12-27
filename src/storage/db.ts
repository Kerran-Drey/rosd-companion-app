import Dexie, { type EntityTable } from 'dexie'
import type { ContentPack } from '../content/schema.ts'
import { contentPackSchema } from '../content/schema.ts'
import type { Part, PartRef } from '../party/content.ts'
import { rangerRecordSchema, type RangerRecord } from './rangers.ts'
import {
  campaignStateSchema,
  currentScenarioSchema,
  quickNotesSchema,
  enemyPortraitsSchema,
  rangerOrderSchema,
  type CampaignState,
  type EnemyPortraits,
  type CurrentScenario,
  type QuickNotes,
  type RangerOrder,
} from './table.ts'

/**
 * Local storage in IndexedDB. Content packs are built from the player's own
 * files. They leave the device only when the player shares them with a linked
 * party, encrypted (see src/party).
 */

export interface StoredPack {
  id: string
  name: string
  kind: ContentPack['kind']
  importedAt: string
  pack: ContentPack
}

/** The linked party this device is in. There is at most one. */
export interface PartyRow {
  id: 'current'
  /** The secret in the invite link. */
  secret: string
  /** Names this device within the party. */
  deviceId: string
  /** Whether the party was opened on the server before. */
  joined: boolean
  epoch?: string
  /** Position in the server's log that `doc` includes. */
  seq: number
  doc: Uint8Array
  /** Changes the server has not confirmed. */
  outbox?: Uint8Array
  /** Rangers brought or made on this device. */
  mine: string[]
  /** This device started the party, so the campaign returns to it. */
  started: boolean
  /** The shared content in use, by hash. */
  content: PartRef[]
}

export class CompanionDb extends Dexie {
  packs!: EntityTable<StoredPack, 'id'>
  rangers!: EntityTable<RangerRecord, 'id'>
  /** Single records keyed by name: the campaign and the current scenario. */
  state!: EntityTable<{ id: string; value: unknown }, 'id'>
  party!: EntityTable<PartyRow, 'id'>
  /** The party's content that came from another member. Removed on leaving. */
  partyParts!: EntityTable<Part, 'hash'>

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
    this.version(4).stores({
      packs: 'id, kind, importedAt',
      rangers: 'id, updatedAt',
      state: 'id',
      party: 'id',
      partyParts: 'hash',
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
  rangerOrder: rangerOrderSchema,
}
type StateKey = keyof typeof STATE_SCHEMAS
export type StateValue = {
  campaign: CampaignState
  currentScenario: CurrentScenario
  quickNotes: QuickNotes
  enemyPortraits: EnemyPortraits
  rangerOrder: RangerOrder
}

/** Read a stored state record, or undefined when missing or unreadable. */
export async function loadState<K extends StateKey>(key: K, database: CompanionDb = db): Promise<StateValue[K] | undefined> {
  const row = await database.state.get(key)
  const parsed = STATE_SCHEMAS[key].safeParse(row?.value)
  return parsed.success ? (parsed.data as StateValue[K]) : undefined
}

export async function saveState<K extends StateKey>(key: K, value: StateValue[K], database: CompanionDb = db): Promise<void> {
  await database.state.put({ id: key, value: STATE_SCHEMAS[key].parse(value) })
}
