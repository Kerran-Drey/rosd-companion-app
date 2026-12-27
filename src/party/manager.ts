import { db as appDb, saveRanger, saveState, type CompanionDb, type PartyRow } from '../storage/db.ts'
import { earnedXp } from '../engine/campaign.ts'
import { detachXp } from '../storage/rangers.ts'
import type { Part } from './content.ts'
import { newRow, PartySession, seedRow, type PartySeed, type PartyState, type Socket } from './session.ts'

/** Opens, joins and leaves the one party this device can be in. */

export interface ManagerOptions {
  /** Address of the sync server, or undefined when this build has none. */
  server: string | undefined
  db?: CompanionDb
  connect?: (room: string) => Socket
  tabs?: boolean
  timing?: ConstructorParameters<typeof PartySession>[1]['timing']
}

export class PartyManager {
  readonly available: boolean
  session: PartySession | undefined
  /** False until the saved party, if any, was opened. */
  loaded = false
  private readonly db: CompanionDb
  private readonly options: ManagerOptions
  private readonly listeners = new Set<() => void>()
  private ownParts: Part[] | undefined

  constructor(options: ManagerOptions) {
    this.options = options
    this.available = !!options.server || !!options.connect
    this.db = options.db ?? appDb
  }

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }

  async load(): Promise<void> {
    try {
      const row = await this.db.party.get('current')
      if (row) this.open(row)
    } finally {
      this.loaded = true
      this.changed()
    }
  }

  async create(seed: PartySeed): Promise<void> {
    await this.replace(seedRow(seed))
  }

  async join(secret: string): Promise<void> {
    await this.replace(newRow({ secret }))
  }

  /** Move the party to a new link. The old one stops working for everyone. */
  async renewLink(): Promise<void> {
    const old = this.session
    if (!old) return
    await old.closeOnServer()
    await this.replace(old.movedRow())
  }

  /**
   * Leave the party. Rangers from this device return to it as they are now,
   * and so does the campaign on the device that started the party. Elsewhere the
   * rangers keep the XP they earned with the party. Returns the campaign when it
   * came back.
   */
  async leave({ keepAll = false }: { keepAll?: boolean } = {}): Promise<Pick<PartyState, 'campaign' | 'scenario'> | undefined> {
    const s = this.session
    if (!s) return undefined
    const { rangers, campaign, scenario, joined } = s.getState()
    if (joined) {
      const logXp = earnedXp(campaign)
      for (const r of rangers) {
        if (keepAll || s.row.mine.includes(r.id)) await saveRanger(s.row.started ? r : detachXp(r, logXp), this.db)
      }
      if (s.row.started) {
        await saveState('campaign', campaign, this.db)
        await saveState('currentScenario', scenario, this.db)
      }
    }
    await s.stop(false)
    await this.db.party.clear()
    await this.db.partyParts.clear()
    this.session = undefined
    this.changed()
    return joined && s.row.started ? { campaign, scenario } : undefined
  }

  /** The content on this device, whenever it changes. */
  setOwnContent(parts: Part[]): void {
    this.ownParts = parts
    this.session?.setOwnContent(parts)
  }

  private async replace(row: PartyRow): Promise<void> {
    await this.session?.stop(false)
    await this.db.party.put(row)
    this.open(row)
    this.changed()
  }

  private open(row: PartyRow): void {
    const { server, connect, tabs, timing } = this.options
    const session = new PartySession(row, {
      connect: connect ?? ((room) => new WebSocket(`${server!.replace(/^http/, 'ws').replace(/\/$/, '')}/party/${room}`) as unknown as Socket),
      save: async (r) => {
        // Another tab may have left the party or moved it on.
        await this.db.transaction('rw', this.db.party, async () => {
          const current = await this.db.party.get('current')
          if (current?.secret === r.secret) await this.db.party.put(r)
        })
      },
      loadParts: () => this.db.partyParts.toArray(),
      saveParts: async (parts) => {
        await this.db.transaction('rw', this.db.partyParts, async () => {
          await this.db.partyParts.clear()
          await this.db.partyParts.bulkPut(parts)
        })
      },
      tabs,
      timing,
    })
    this.session = session
    if (this.ownParts) session.setOwnContent(this.ownParts)
    void session.start()
  }

  private changed(): void {
    for (const f of [...this.listeners]) f()
  }
}
