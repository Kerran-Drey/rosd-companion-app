import Dexie, { type EntityTable } from 'dexie'
import type { ContentPack } from '../content/schema.ts'
import { contentPackSchema } from '../content/schema.ts'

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

  constructor(name = 'rosd-companion') {
    super(name)
    this.version(1).stores({
      packs: 'id, kind, importedAt',
    })
  }
}

export const db = new CompanionDb()

/** Save a pack, replacing any earlier import with the same id. */
export async function savePack(pack: ContentPack, database: CompanionDb = db): Promise<void> {
  const valid = contentPackSchema.parse(pack)
  await database.packs.put({
    id: valid.id,
    name: valid.name,
    kind: valid.kind,
    importedAt: new Date().toISOString(),
    pack: valid,
  })
}

export async function listPacks(database: CompanionDb = db): Promise<StoredPack[]> {
  return database.packs.orderBy('importedAt').toArray()
}

export async function deletePack(id: string, database: CompanionDb = db): Promise<void> {
  await database.packs.delete(id)
}
