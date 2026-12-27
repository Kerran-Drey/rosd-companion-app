import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { MemoryStore } from '../../server/src/memory-store.ts'
import { Room, type Peer } from '../../server/src/room.ts'
import { emptyHomebrewPack, upsertEntry } from '../content/homebrew-edit.ts'
import { contentPackSchema } from '../content/schema.ts'
import { CompanionDb, listRangers, loadState, saveRanger } from '../storage/db.ts'
import { newCompanion, newRanger, rangerXp } from '../storage/rangers.ts'
import { emptyCampaign, emptyScenario } from '../storage/table.ts'
import { partsOf } from './content.ts'
import { deriveKeys, inviteLink, newSecret, seal, secretFrom, unseal } from './crypto.ts'
import { applyChanges, putRecord } from './doc.ts'
import { PartyManager } from './manager.ts'
import type { Socket } from './session.ts'

/** The real room code, joined up in memory. */
class FakeServer {
  rooms = new Map<string, { room: Room; store: MemoryStore; peers: Peer[]; relayed: number; seen: Uint8Array[] }>()

  room(id: string) {
    let r = this.rooms.get(id)
    if (!r) {
      const peers: Peer[] = []
      const store = new MemoryStore()
      r = { store, peers, room: new Room(store, () => peers), relayed: 0, seen: [] }
      this.rooms.set(id, r)
    }
    return r
  }

  connect(id: string): Socket {
    const r = this.room(id)
    let open = true
    const client: Socket = {
      binaryType: '',
      onopen: null,
      onmessage: null,
      onclose: null,
      send: (d) => {
        if (d === 'ping') return void setTimeout(() => client.onmessage?.({ data: 'pong' }))
        const copy = typeof d === 'string' ? d : new Uint8Array(d)
        setTimeout(() => {
          if (!open) return
          if (typeof copy !== 'string') {
            if (copy[0] === 3) r.relayed++
            r.seen.push(copy)
          }
          r.room.receive(peer, copy)
        })
      },
      close: () => drop(),
    }
    const drop = () => {
      if (!open) return
      open = false
      r.peers.splice(r.peers.indexOf(peer), 1)
      r.room.left(peer)
      setTimeout(() => client.onclose?.())
    }
    const peer: Peer = {
      ready: false,
      send: (d) => {
        const data = typeof d === 'string' ? d : d.slice().buffer
        setTimeout(() => client.onmessage?.({ data }))
      },
      close: drop,
    }
    r.peers.push(peer)
    setTimeout(() => client.onopen?.())
    return client
  }
}

let n = 0
const open: PartyManager[] = []

function device(server: FakeServer) {
  const link = { online: true, sockets: [] as Socket[] }
  const db = new CompanionDb(`party-test-${n++}`)
  const make = () => {
    const m = new PartyManager({
      server: undefined,
      db,
      timing: { send: 5, save: 5, ask: 60, answer: 10, retry: 10, retryMax: 20 },
      connect: (room) => {
        if (!link.online) throw new Error('offline')
        const s = server.connect(room)
        link.sockets.push(s)
        return s
      },
    })
    open.push(m)
    return m
  }
  return {
    db,
    make,
    m: make(),
    goOffline: () => {
      link.online = false
      for (const s of link.sockets.splice(0)) s.close()
    },
    goOnline: () => (link.online = true),
  }
}

const state = (m: PartyManager) => m.session!.getState()
const until = (f: () => boolean) => vi.waitFor(() => expect(f()).toBe(true), { timeout: 3000, interval: 5 })
const settled = (...ms: PartyManager[]) => until(() => ms.every((m) => state(m).status === 'online' && !state(m).unsent))

const pack = contentPackSchema.parse({
  format: 'rosd-companion/content-pack@1',
  id: 'pdf:test',
  name: 'Test book',
  kind: 'pdf',
  createdAt: '2026-01-01',
  quickRules: [{ id: 'q', title: 'Zorble', body: 'Zorbles go first.', source: { pack: 'pdf:test' } }],
})

async function party() {
  const server = new FakeServer()
  const a = device(server)
  const b = device(server)
  const [ann, bo] = [newRanger('Ann'), newRanger('Bo')]
  ann.companions = [newCompanion('companion:x', 'Rex'), newCompanion('companion:x', 'Tib')]
  a.m.setOwnContent(await partsOf([pack], [], {}))
  await a.m.create({ name: 'Table', rangers: [ann, bo], campaign: emptyCampaign(), scenario: emptyScenario() })
  await settled(a.m)
  await b.m.join(state(a.m).link)
  await until(() => state(b.m).joined)
  await settled(a.m, b.m)
  const room = [...server.rooms.values()][0]
  const get = (m: PartyManager, name: string) => state(m).rangers.find((r) => r.build.name === name)!
  return { server, room, a, b, get }
}

afterEach(async () => {
  for (const m of open.splice(0)) await m.session?.stop(false)
})

describe('invite links', () => {
  it('carries the secret only in the fragment, and is found in pasted text', () => {
    const secret = newSecret()
    const link = inviteLink(secret, 'https://example.org/app/?x=1#old')
    expect(link).toBe(`https://example.org/app/#party=${secret}`)
    expect(secretFrom(` ${link} `)).toBe(secret)
    expect(secretFrom(secret)).toBe(secret)
    expect(secretFrom('https://example.org/app/#party=short')).toBeUndefined()
  })

  it('encrypts so that another key, purpose or a changed byte fails', async () => {
    const keys = await deriveKeys(newSecret())
    const data = new TextEncoder().encode('zorble '.repeat(500))
    const sealed = await seal(keys, 'state', data)
    expect(sealed.length).toBeLessThan(500)
    expect(await unseal(keys, 'state', sealed)).toEqual(data)
    await expect(unseal(keys, 'relay', sealed)).rejects.toThrow()
    await expect(unseal(await deriveKeys(newSecret()), 'state', sealed)).rejects.toThrow()
    sealed[20] ^= 1
    await expect(unseal(keys, 'state', sealed)).rejects.toThrow()
  })
})

describe('changes to a record', () => {
  const two = (start: object) => {
    const [x, y] = [new Y.Doc(), new Y.Doc()]
    putRecord(x.getMap('r'), start)
    Y.applyUpdate(y, Y.encodeStateAsUpdate(x))
    const sync = () => {
      Y.applyUpdate(y, Y.encodeStateAsUpdate(x))
      Y.applyUpdate(x, Y.encodeStateAsUpdate(y))
      expect(x.getMap('r').toJSON()).toEqual(y.getMap('r').toJSON())
      return x.getMap('r').toJSON()
    }
    return { x: x.getMap('r'), y: y.getMap('r'), sync }
  }

  it('keeps entries that others added, edited and removed at the same time', () => {
    const { x, y, sync } = two({ enemies: [{ enemyId: 'a', killed: 0 }, { enemyId: 'b', killed: 0 }, { enemyId: 'c', killed: 0 }] })
    const base = x.toJSON() as { enemies: { enemyId: string; killed: number }[] }
    applyChanges(x, base, { enemies: [...base.enemies.slice(1), { enemyId: 'd', killed: 0 }] })
    applyChanges(y, base, { enemies: [...base.enemies.map((e) => (e.enemyId === 'b' ? { ...e, killed: 2 } : e)), { enemyId: 'e', killed: 1 }] })
    const result = sync().enemies as typeof base.enemies
    expect(result.map((e) => e.enemyId).sort()).toEqual(['b', 'c', 'd', 'e'])
    expect(result.find((e) => e.enemyId === 'b')!.killed).toBe(2)
  })

  it('leaves alone what the player did not change, even when they saw an older version', () => {
    const { x, sync } = two({ name: 'Ann', play: { wounds: 0, notes: '' } })
    const seen = x.toJSON()
    applyChanges(x, seen, { ...seen, play: { wounds: 3, notes: '' } })
    applyChanges(x, seen, { ...seen, name: 'Anna' })
    expect(sync()).toEqual({ name: 'Anna', play: { wounds: 3, notes: '' } })
  })

  it('removes optional fields', () => {
    const { x, sync } = two({ name: 'Ann', portrait: 'data:x' })
    const seen = x.toJSON()
    applyChanges(x, seen, { ...seen, portrait: undefined })
    expect(sync()).toEqual({ name: 'Ann' })
  })
})

describe('a linked party', () => {
  it('keeps edits to different sheets, and to different fields of one sheet, made while offline', async () => {
    const { a, b, get } = await party()
    a.goOffline()
    b.goOffline()
    await until(() => state(a.m).status === 'offline' && state(b.m).status === 'offline')

    const annA = get(a.m, 'Ann')
    a.m.session!.updateRanger({ ...annA, play: { ...annA.play, wounds: 4 }, companions: annA.companions.filter((c) => c.name !== 'Rex') }, annA)
    const bo = get(b.m, 'Bo')
    b.m.session!.updateRanger({ ...bo, campaignXp: 50 }, bo)
    const annB = get(b.m, 'Ann')
    b.m.session!.updateRanger({ ...annB, play: { ...annB.play, notes: 'Lost a boot' }, companions: annB.companions.map((c) => (c.name === 'Tib' ? { ...c, wounds: 2 } : c)) }, annB)
    b.m.session!.setCampaign((c) => ({ ...c, scenarios: [{ title: 'One', xp: 10, color: 'amber' }] }))

    a.goOnline()
    b.goOnline()
    await settled(a.m, b.m)
    await until(() => get(a.m, 'Bo').campaignXp === 50 && get(b.m, 'Ann').play.wounds === 4)
    for (const m of [a.m, b.m]) {
      expect(get(m, 'Ann').play).toMatchObject({ wounds: 4, notes: 'Lost a boot' })
      expect(get(m, 'Ann').companions.map((c) => [c.name, c.wounds])).toEqual([['Tib', 2]])
      expect(state(m).campaign.scenarios).toMatchObject([{ title: 'One', xp: 10, color: 'amber' }])
    }
  })

  it('syncs through the server when the players are never online together', async () => {
    const { a, b, get } = await party()
    b.goOffline()
    const ann = get(a.m, 'Ann')
    a.m.session!.updateRanger({ ...ann, campaignXp: 7 }, ann)
    await settled(a.m)
    a.goOffline()
    b.goOnline()
    await until(() => get(b.m, 'Ann').campaignXp === 7)
  })

  it('hands the content to a player without any, and the server neither stores nor can read it', async () => {
    const { room, b } = await party()
    await until(() => !!state(b.m).content)
    expect(state(b.m).content!.packs[0].quickRules[0].body).toBe('Zorbles go first.')
    expect(room.relayed).toBeGreaterThan(0)
    const sent = room.seen.map((x) => new TextDecoder('latin1').decode(x)).join()
    expect(sent).not.toMatch(/Zorble|Test book|Ann/)
    // Even with the key, what is stored holds no content.
    const keys = await deriveKeys(state(b.m).link)
    const stored = await Promise.all(room.store.rows.map(async (r) => new TextDecoder('latin1').decode(await unseal(keys, 'state', r.data))))
    expect(stored.join()).toContain('Ann')
    expect(stored.join()).not.toContain('Zorbles go first')
  })

  it('hands on a changed book entry the same way, without storing it', async () => {
    const { room, a, b } = await party()
    const rule = { id: 'injury:q', name: 'Zorbled', nameHash: '', hooks: [], description: 'Zorbles bite.', source: { pack: '' } }
    const changed = await upsertEntry(emptyHomebrewPack(), 'injuries', rule)
    a.m.setOwnContent(await partsOf([pack, changed], [], {}))
    await until(() => state(b.m).content?.packs.length === 2)
    expect(state(b.m).content!.packs[1].injuries[0].description).toBe('Zorbles bite.')
    await settled(a.m, b.m)
    const keys = await deriveKeys(state(b.m).link)
    const stored = await Promise.all(room.store.rows.map(async (r) => new TextDecoder('latin1').decode(await unseal(keys, 'state', r.data))))
    expect(stored.join()).toContain('My homebrew')
    expect(stored.join()).not.toMatch(/Zorble/)
  })

  it('lets a guest pass the content on while the first player is away', async () => {
    const { server, a, b } = await party()
    await until(() => !!state(b.m).content)
    a.goOffline()
    const c = device(server)
    await c.m.join(state(b.m).link)
    await until(() => !!state(c.m).content)
    expect(state(c.m).content!.packs[0].name).toBe('Test book')
  })

  it('needs no transfer when the player imported the same book', async () => {
    const server = new FakeServer()
    const [a, b] = [device(server), device(server)]
    a.m.setOwnContent(await partsOf([pack], [], {}))
    b.m.setOwnContent(await partsOf([{ ...pack, createdAt: '2026-05-05' }], [], {}))
    await a.m.create({ name: '', rangers: [], campaign: emptyCampaign(), scenario: emptyScenario() })
    await settled(a.m)
    a.goOffline()
    await b.m.join(state(a.m).link)
    await until(() => !!state(b.m).content)
    expect([...server.rooms.values()][0].relayed).toBe(0)
  })

  it('follows the first player when their content changes', async () => {
    const { a, b } = await party()
    await until(() => !!state(b.m).content)
    const more = { ...pack, id: 'pdf:two', name: 'Second book' }
    a.m.setOwnContent(await partsOf([pack, more], [], { h: 'data:image/jpeg;base64,x' }))
    await until(() => state(b.m).content!.packs.length === 2)
    expect(state(b.m).content!.portraits).toEqual({ h: 'data:image/jpeg;base64,x' })
  })

  it('opens again after a restart with changes that were not sent', async () => {
    const { a, b, get } = await party()
    a.goOffline()
    const ann = get(a.m, 'Ann')
    a.m.session!.updateRanger({ ...ann, campaignXp: 99 }, ann)
    await a.m.session!.stop()
    a.goOnline()
    const again = a.make()
    await again.load()
    await until(() => get(b.m, 'Ann').campaignXp === 99)
  })

  it('restores a party that the server lost', async () => {
    const { server, a, b, get } = await party()
    a.goOffline()
    b.goOffline()
    server.rooms.clear()
    const bo = get(b.m, 'Bo')
    b.m.session!.updateRanger({ ...bo, campaignXp: 5 }, bo)
    a.goOnline()
    await settled(a.m)
    b.goOnline()
    await until(() => get(a.m, 'Bo').campaignXp === 5)
  })

  it('replaces a long log with one snapshot that a new player can open', async () => {
    const { server, room, a, get } = await party()
    for (let i = 1; i <= 210; i++) {
      const ann = get(a.m, 'Ann')
      a.m.session!.updateRanger({ ...ann, campaignXp: i }, ann)
      await settled(a.m)
    }
    await until(() => room.store.rows.length < 50)
    const c = device(server)
    await c.m.join(state(a.m).link)
    await until(() => state(c.m).joined && get(c.m, 'Ann')?.campaignXp === 210)
  }, 15_000)

  it('says when a link leads nowhere, without making a party there', async () => {
    const server = new FakeServer()
    const a = device(server)
    await a.m.join(newSecret())
    await until(() => state(a.m).status === 'missing')
    expect([...server.rooms.values()][0].store.meta()).toBeUndefined()
  })

  it('moves to a new link, and the old one stops working', async () => {
    const { server, room, a, b, get } = await party()
    const old = state(a.m).link
    await a.m.renewLink()
    await until(() => state(b.m).status === 'closed')
    await settled(a.m)
    expect(state(a.m).link).not.toBe(old)
    expect(room.store.rows).toEqual([])
    const c = device(server)
    await c.m.join(old)
    await until(() => state(c.m).status === 'closed')
    await c.m.leave()
    await c.m.join(state(a.m).link)
    await until(() => !!get(c.m, 'Ann'))
  })

  it('lets a guest\'s ranger keep the XP from the party\'s log on leaving', async () => {
    const { a, b, get } = await party()
    b.m.session!.addRanger({ ...newRanger('Cy'), otherXp: 5 })
    a.m.session!.setCampaign((c) => ({ ...c, scenarios: [{ title: 'One', xp: 100 }] }))
    await until(() => !!get(b.m, 'Cy') && state(b.m).campaign.scenarios.length === 1)
    await b.m.leave()
    expect(rangerXp((await listRangers(b.db))[0], 0)).toBe(105)
  })

  it('returns your own rangers when you leave, and removes the shared content', async () => {
    const { a, b, get } = await party()
    const cy = newRanger('Cy')
    await saveRanger(cy, b.db)
    b.m.session!.addRanger(cy)
    await until(() => !!get(a.m, 'Cy') && !!state(b.m).content)
    const seen = get(a.m, 'Cy')
    a.m.session!.updateRanger({ ...seen, campaignXp: 30 }, seen)
    await until(() => get(b.m, 'Cy').campaignXp === 30)
    await until(() => state(b.m).content !== undefined)
    await b.m.leave()
    expect((await listRangers(b.db)).map((r) => [r.build.name, r.campaignXp])).toEqual([['Cy', 30]])
    expect(await loadState('campaign', b.db)).toBeUndefined()
    expect(await b.db.partyParts.count()).toBe(0)
    expect(await b.db.party.count()).toBe(0)

    await a.m.leave({ keepAll: true })
    expect((await listRangers(a.db)).map((r) => r.build.name).sort()).toEqual(['Ann', 'Bo', 'Cy'])
    expect(await loadState('campaign', a.db)).toEqual(emptyCampaign())
  })
})
