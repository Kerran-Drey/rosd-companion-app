import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { MemoryStore } from '../../server/src/memory-store.ts'
import { Room, type Peer } from '../../server/src/room.ts'
import { emptyHomebrewPack, removeEntry, upsertEntry } from '../content/homebrew-edit.ts'
import { contentPackSchema, type ContentPack, type Enemy, type RangerClass } from '../content/schema.ts'
import { CompanionDb, listRangers, loadState, saveRanger } from '../storage/db.ts'
import { newCompanion, newRanger, rangerXp } from '../storage/rangers.ts'
import { emptyCampaign, emptyScenario } from '../storage/table.ts'
import { diffHomebrew, importsOnly, newLabels, packAfterLeaving, partyContent, references, sharedFrom, usedBy } from './content.ts'
import { deriveKeys, inviteLink, newSecret, seal, secretFrom, unseal } from './crypto.ts'
import { applyChanges, putRecord } from './doc.ts'
import { PartyManager } from './manager.ts'
import { diffText, patchText } from './patch.ts'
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
      timing: { send: 5, save: 5, retry: 10, retryMax: 20 },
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

const source = { pack: 'pdf:test' }
const pack = contentPackSchema.parse({
  format: 'rosd-companion/content-pack@1',
  id: 'pdf:test',
  name: 'Test book',
  kind: 'pdf',
  createdAt: '2026-01-01',
  enemies: [
    { id: 'enemy:z', name: 'Zorble', nameHash: 'z', source, notes: 'Zorbles bite first and ask later.', stats: { move: 6, fight: 1, shoot: 0, armour: 10, will: 0, health: 8 }, xp: 3 },
  ],
  traits: [{ id: 'trait:q', name: 'Quibbling', nameHash: 'q', source, description: 'You quibble at length.', buildPoints: 1 }],
  quickRules: [{ id: 'q', title: 'Zorble', body: 'Zorbles go first.', source }],
})
const nothing = { homebrew: {}, changes: {}, notes: [], portraits: {} }

/** The content as the app on this device shows it. */
function view(m: PartyManager, packs: ContentPack[] = [pack]) {
  const s = state(m)
  return partyContent({ builtin: [], packs, ...s, refs: references([s.rangers, s.scenario, s.homebrew]) })
}
const zorble = (m: PartyManager) => view(m).library.tables.enemies.byId.get('enemy:z')!

/** Edit an entry as the Homebrew form does. */
async function change<T extends 'enemies' | 'traits' | 'classes'>(m: PartyManager, table: T, id: string, f: (e: ContentPack[T][number]) => ContentPack[T][number]) {
  const content = view(m)
  const entry = content.library.tables[table].byId.get(id) as ContentPack[T][number]
  m.session!.editHomebrew(diffHomebrew(content, await upsertEntry(content.pack, table, f(structuredClone(entry)))))
}

/** Everything the server holds, opened with the party's key. */
async function onServer(room: { seen: Uint8Array[] }, m: PartyManager) {
  const keys = await deriveKeys(state(m).link)
  const texts = await Promise.all(room.seen.map(async (r) => new TextDecoder('latin1').decode(await unseal(keys, 'state', r.subarray(5)))))
  return texts.join()
}

async function party() {
  const server = new FakeServer()
  const a = device(server)
  const b = device(server)
  const [ann, bo] = [newRanger('Ann'), newRanger('Bo')]
  ann.companions = [newCompanion('companion:x', 'Rex'), newCompanion('companion:x', 'Tib')]
  await a.m.create({ ...nothing, name: 'Table', rangers: [ann, bo], campaign: emptyCampaign(), scenario: emptyScenario() })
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

  it('lets any player edit a book entry, and merges edits to different fields', async () => {
    const { a, b } = await party()
    a.goOffline()
    b.goOffline()
    await until(() => state(a.m).status === 'offline' && state(b.m).status === 'offline')
    await change(b.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, stats: { ...e.stats, health: 12 }, notes: 'Zorbles bite first and never ask later.' }))
    await change(a.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, stats: { ...e.stats, fight: 4 }, xp: null }))
    a.goOnline()
    b.goOnline()
    await settled(a.m, b.m)
    await until(() => zorble(a.m).stats.health === 12 && zorble(b.m).stats.fight === 4)
    for (const m of [a.m, b.m]) {
      expect(zorble(m)).toMatchObject({ stats: { move: 6, fight: 4, health: 12 }, xp: null, notes: 'Zorbles bite first and never ask later.' })
    }
    // Undone by the other player.
    const seen = view(a.m)
    a.m.session!.editHomebrew(diffHomebrew(seen, removeEntry(seen.pack, 'enemies', 'enemy:z')))
    await until(() => zorble(b.m).stats.health === 8)
    expect(state(b.m).changes).toEqual({})
  })

  it('drops the change when a field gets its original value back', async () => {
    const { a, b } = await party()
    await change(a.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, stats: { ...e.stats, health: 12 }, xp: 5 }))
    await until(() => zorble(b.m).xp === 5)
    await change(b.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, xp: 3 }))
    await until(() => zorble(a.m).xp === 3)
    // The test book's name hash is not a real one, so that field always counts as changed.
    expect(Object.keys(state(a.m).changes).filter((k) => !k.endsWith('nameHash'))).toEqual(['enemy:z|stats.health'])
  })

  it('sends no book text, not even to those with the key', async () => {
    const { room, a, b } = await party()
    await change(a.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, notes: `${e.notes} Beware.` }))
    const cls = { id: 'class:hb-1', name: 'Tinker', nameHash: '', hooks: [], source, buildPoints: 5, skills: {}, limitations: [], innate: [] }
    const stats = { move: 6, fight: 1, shoot: 1, armour: 10, will: 1, health: 10 }
    const traits = [{ nameHash: 'q', name: 'Quibbling', ref: 'trait:q', description: 'You quibble at length.' }]
    const seen = view(a.m)
    a.m.session!.editHomebrew(diffHomebrew(seen, await upsertEntry(seen.pack, 'classes', { ...cls, stats, traits })))
    a.m.session!.addLabels(newLabels(['enemy:z', 'trait:q'], {}, seen.imports, [pack]))
    await until(() => !!state(b.m).homebrew['class:hb-1'] && zorble(b.m).notes === 'Zorbles bite first and ask later. Beware.')
    // The receiver's own book fills in the description.
    expect((view(b.m).library.tables.classes.byId.get('class:hb-1') as RangerClass).traits[0].description).toBe('You quibble at length.')
    await settled(a.m, b.m)
    const sent = await onServer(room, a.m)
    expect(sent).toContain('Beware.')
    expect(sent).toContain('Tinker')
    expect(sent).not.toMatch(/bite|quibble|ask later|go first/)
  })

  it('shares homebrew, rule notes and enemy portraits both ways', async () => {
    const { a, b } = await party()
    const seen = view(b.m)
    const enemy = { ...pack.enemies[0], id: 'enemy:hb-1', name: 'Gribble', notes: 'Hides.' }
    b.m.session!.editHomebrew(diffHomebrew(seen, await upsertEntry(seen.pack, 'enemies', enemy)))
    b.m.session!.setNotes((n) => [...n, { id: '1', section: '', title: 'One', body: '' }, { id: '2', section: '', title: 'Two', body: '' }])
    b.m.session!.setPortraits((p) => ({ ...p, z: 'data:x' }))
    await until(() => !!state(a.m).homebrew['enemy:hb-1'] && state(a.m).notes.length === 2 && !!state(a.m).portraits.z)
    await change(a.m, 'enemies', 'enemy:hb-1', (e: Enemy) => ({ ...e, stats: { ...e.stats, health: 1 } }))
    a.m.session!.setNotes((n) => n.map((x) => (x.id === '1' ? { ...x, body: 'Text' } : x)).filter((x) => x.id !== '2'))
    a.m.session!.setPortraits(() => ({}))
    await until(() => state(b.m).notes.length === 1 && !state(b.m).portraits.z)
    expect(state(b.m).notes).toEqual([{ id: '1', section: '', title: 'One', body: 'Text' }])
    const got = view(b.m).library.tables.enemies.byId.get('enemy:hb-1')!
    expect(got).toMatchObject({ name: 'Gribble', notes: 'Hides.', stats: { health: 1 } })
    const now = view(a.m)
    a.m.session!.editHomebrew(diffHomebrew(now, removeEntry(now.pack, 'enemies', 'enemy:hb-1')))
    await until(() => !state(b.m).homebrew['enemy:hb-1'])
  })

  it('names what a player without the book is missing', async () => {
    const { a, b } = await party()
    a.m.session!.setScenario((s) => ({ ...s, enemies: [{ enemyId: 'enemy:z', killed: 0 }] }))
    await change(a.m, 'enemies', 'enemy:z', (e: Enemy) => ({ ...e, xp: 9 }))
    a.m.session!.addLabels(newLabels(['enemy:z'], {}, view(a.m).imports, [pack]))
    await until(() => !!state(b.m).labels['enemy:z'] && state(b.m).scenario.enemies.length === 1)
    const without = view(b.m, [])
    expect(without.missing).toContainEqual({ id: 'enemy:z', label: { name: 'Zorble', book: 'Test book' } })
    expect(without.library.tables.enemies.byId.get('enemy:z')!.name).toBe('Zorble')
    // It can't be picked, and does not count as an entry.
    expect(without.library.tables.enemies.all).toEqual([])
    expect(view(b.m).missing.map((x) => x.id)).not.toContain('enemy:z')
  })

  it('adds the homebrew of the device that started an older party once', async () => {
    const { a, b } = await party()
    a.m.session!.contribute({ ...nothing, notes: [{ id: '1', section: '', title: 'One', body: '' }], portraits: { z: 'data:x' } })
    await until(() => state(b.m).notes.length === 1)
    b.m.session!.setPortraits(() => ({ z: 'data:y' }))
    await until(() => state(a.m).portraits.z === 'data:y')
    a.m.session!.contribute({ ...nothing, portraits: { z: 'data:x', y: 'data:z' } })
    expect(state(a.m).portraits).toEqual({ z: 'data:y', y: 'data:z' })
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

  it('returns your own rangers when you leave', async () => {
    const { a, b, get } = await party()
    const cy = newRanger('Cy')
    await saveRanger(cy, b.db)
    b.m.session!.addRanger(cy)
    await until(() => !!get(a.m, 'Cy'))
    const seen = get(a.m, 'Cy')
    a.m.session!.updateRanger({ ...seen, campaignXp: 30 }, seen)
    await until(() => get(b.m, 'Cy').campaignXp === 30)
    await b.m.leave()
    expect((await listRangers(b.db)).map((r) => [r.build.name, r.campaignXp])).toEqual([['Cy', 30]])
    expect(await loadState('campaign', b.db)).toBeUndefined()
    expect(await b.db.party.count()).toBe(0)

    await a.m.leave({ keepAll: true })
    expect((await listRangers(a.db)).map((r) => r.build.name).sort()).toEqual(['Ann', 'Bo', 'Cy'])
    expect(await loadState('campaign', a.db)).toEqual(emptyCampaign())
  })
})

describe('content on one device', () => {
  const start = { builtin: [], packs: [pack], homebrew: {}, changes: {}, labels: {}, refs: [] }
  const own = { ...pack.enemies[0], id: 'enemy:hb-1', name: 'Gribble' }
  const local = async () => {
    const p = await upsertEntry(emptyHomebrewPack(), 'enemies', own)
    const changed = await upsertEntry(p, 'enemies', { ...pack.enemies[0], xp: 7 })
    return upsertEntry(changed, 'enemies', { ...own, id: 'enemy:gone', name: 'From a book I removed' })
  }

  it('splits the homebrew pack into own entries and changed fields, and puts it together again', async () => {
    const shared = sharedFrom(await local(), importsOnly([], [pack]))
    expect(Object.keys(shared.homebrew)).toEqual(['enemy:hb-1'])
    // The test book's name hash is not a real one.
    expect(shared.changes['enemy:z|xp']).toEqual({ value: 7 })
    const content = partyContent({ ...start, ...shared })
    expect(content.pack.enemies.map((e) => [e.id, e.xp])).toEqual([['enemy:hb-1', 3], ['enemy:z', 7]])
    expect(diffHomebrew(content, content.pack)).toEqual({ put: [], remove: [], changes: {}, undo: [], skipped: 0 })
  })

  it('finds the entry of a player whose sheet spells it differently, and follows their edits', () => {
    const sheet = contentPackSchema.parse({ ...pack, id: 'personal:sheet', kind: 'personal', enemies: [{ ...pack.enemies[0], id: 'enemy:s', name: 'Zorble Chieftan', notes: 'Bites.' }] })
    const changes = { 'enemy:b|xp': { value: 9 }, 'enemy:b|notes': { text: { of: 'x', ops: [3] } } }
    const labels = { 'enemy:b': { name: 'Zorble Chieftain', book: 'Test book' } }
    const content = partyContent({ ...start, packs: [sheet], changes, labels, refs: ['enemy:b'] })
    expect(content.missing).toEqual([])
    expect(content.library.aliases.get('enemy:b')).toBe('enemy:s')
    expect(content.library.tables.enemies.byId.get('enemy:s')).toMatchObject({ xp: 9, notes: 'Bites.' })
    expect(content.unfit).toEqual(['Zorble Chieftan'])
    const edit = diffHomebrew(content, { ...content.pack, enemies: [{ ...content.pack.enemies[0], xp: 1 }] })
    expect(edit).toMatchObject({ undo: ['enemy:b|xp'], changes: { 'enemy:s|xp': { value: 1 } } })
  })

  it('brings the homebrew that a ranger uses, down to a class trait', () => {
    const homebrew = { 'class:hb-1': { traits: [{ ref: 'trait:hb-2' }] }, 'trait:hb-2': {}, 'trait:hb-3': {} }
    expect(Object.keys(usedBy({ homebrew, changes: {} }, { classId: 'class:hb-1' }).homebrew)).toEqual(['class:hb-1', 'trait:hb-2'])
  })

  it('keeps the right homebrew after leaving', async () => {
    const mine = await local()
    const homebrew = { 'enemy:hb-9': { ...own, id: 'enemy:hb-9', name: 'Party made' } }
    const content = partyContent({ ...start, homebrew, changes: { 'enemy:z|xp': { value: 1 } } })
    const ids = (p: ContentPack) => p.enemies.map((e) => `${e.id} ${e.xp}`).sort()
    expect(ids(packAfterLeaving(mine, content, true))).toEqual(['enemy:gone 3', 'enemy:hb-9 3', 'enemy:z 1'])
    expect(ids(packAfterLeaving(mine, content, false))).toEqual(['enemy:gone 3', 'enemy:hb-1 3', 'enemy:hb-9 3', 'enemy:z 7'])
  })

  it('applies a text change only to the text it was made for', () => {
    const from = 'Roll a die.\nOn a six,  you win the day.'
    for (const to of ['', from, 'Roll two dice.\nOn a six,  you lose the day.', `${from} Then rest.`, 'Other words']) {
      const p = diffText(from, to)
      expect(patchText(from, p)).toBe(to)
      expect(patchText(`${from}!`, p)).toBeUndefined()
    }
    expect(JSON.stringify(diffText(from, from.replace('six', 'five')))).not.toMatch(/Roll|day/)
    expect(patchText('', diffText('', 'New'))).toBe('New')
  })
})
