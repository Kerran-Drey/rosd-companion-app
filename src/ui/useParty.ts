import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { HOMEBREW_EDIT_PACK_ID } from '../content/homebrew-edit.ts'
import {
  diffHomebrew,
  importsOnly,
  newLabels,
  packAfterLeaving,
  partyContent,
  references,
  sharedFrom,
  usedBy,
  type PartyContent,
} from '../party/content.ts'
import { secretFrom } from '../party/crypto.ts'
import { same } from '../party/doc.ts'
import { PartyManager } from '../party/manager.ts'
import { SYNC_SERVER } from '../party/server.ts'
import type { Contribution, PartySession, PartyState } from '../party/session.ts'
import type { RangerRecord } from '../storage/rangers.ts'
import type { CampaignState, CurrentScenario, EnemyPortraits, QuickNotes } from '../storage/table.ts'
import type { LibraryState } from './useLibrary.ts'
import type { RangersState } from './useRangers.ts'

const manager = new PartyManager({ server: SYNC_SERVER, tabs: true })
if (manager.available) void manager.load()

const never = () => () => {}

export interface Party {
  manager: PartyManager
  session: PartySession
  state: PartyState
  /** This device's imports with what the party's players made and changed. */
  library: LibraryState
  content: PartyContent
  /** Books of the player who started the party that are not on this device. */
  missingBooks: string[]
  rangers: RangersState
  /** What this device made that the party does not have. */
  notShared: { entries: number; changed: number; notes: number; portraits: number }
  /** Add it to the party. With records, only what they use. */
  bring: (records?: RangerRecord[]) => void
  leave: (options: { keepAll: boolean }) => Promise<{ campaign: CampaignState; scenario: CurrentScenario } | undefined>
}

export interface OwnNotes {
  notes: QuickNotes
  setNotes: (f: (n: QuickNotes) => QuickNotes) => void
  portraits: EnemyPortraits
  setPortraits: (f: (p: EnemyPortraits) => EnemyPortraits) => void
  loading: boolean
}

/** The linked party this device is in, and the invite link the app was opened with. */
export function useParty(own: LibraryState, ownNotes: OwnNotes) {
  const session = useSyncExternalStore(manager.subscribe, () => manager.session)
  const loaded = useSyncExternalStore(manager.subscribe, () => manager.loaded) || !manager.available
  const state = useSyncExternalStore(session?.subscribe ?? never, () => session?.getState())
  const [invite, setInvite] = useInvite()

  useEffect(() => {
    if (!session) return
    const onChange = () => (document.visibilityState === 'hidden' ? void session.saveNow() : session.reconnect())
    const onLeave = () => void session.saveNow()
    const onOnline = () => session.reconnect()
    document.addEventListener('visibilitychange', onChange)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onChange)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('online', onOnline)
    }
  }, [session])

  const { stored, builtin } = own
  const { notes, portraits } = ownNotes
  const packs = useMemo(() => stored.map((s) => s.pack), [stored])
  const localPack = packs.find((p) => p.id === HOMEBREW_EDIT_PACK_ID)
  /** What the player made on this device, ready to go into a party. */
  const contribution = useMemo<Contribution>(
    () => ({ ...sharedFrom(localPack, importsOnly(builtin, packs)), notes, portraits }),
    [localPack, builtin, packs, notes, portraits],
  )

  const { rangers: list, scenario, homebrew, changes, labels, books, joined } = state ?? {}
  // As text, so that it only changes with the ids themselves.
  const refs = useMemo(() => [...references([list, scenario, homebrew])].sort().join('\n'), [list, scenario, homebrew])
  const content = useMemo(
    () => homebrew && changes && labels && partyContent({ builtin, packs, homebrew, changes, labels, refs: refs ? refs.split('\n') : [] }),
    [builtin, packs, homebrew, changes, labels, refs],
  )

  // Name the entries in use, for players who do not have the book.
  const ready = !!session && !!joined && !own.loading && !ownNotes.loading
  useEffect(() => {
    if (!ready || !content || !labels || !changes) return
    const ids = [...(refs ? refs.split('\n') : []), ...Object.keys(changes).map((k) => k.slice(0, k.lastIndexOf('|')))]
    const added = newLabels(ids, labels, content.imports, packs)
    if (Object.keys(added).length) session.addLabels(added)
  }, [ready, session, content, labels, changes, refs, packs])

  const started = !!session?.row.started
  useEffect(() => {
    if (!ready || !started || !books) return
    const now = Object.fromEntries(packs.filter((p) => p.kind === 'pdf').map((p) => [p.id, p.name]))
    if (!same(now, books)) session.setBooks(now)
  }, [ready, started, session, books, packs])

  // A party from before homebrew was shared: the device that started it adds its own once.
  const old = ready && started && state?.status === 'online' && !state.shared
  useEffect(() => {
    if (old) session?.contribute(contribution)
  }, [old, session, contribution])

  const rangers = useMemo<RangersState | undefined>(
    () =>
      session &&
      list && {
        rangers: list,
        loading: false,
        error: undefined,
        update: (next, base) => session.updateRanger(next, base),
        add: async (r) => session.addRanger(r),
        remove: async (id) => session.removeRanger(id),
      },
    [session, list],
  )

  const library = useMemo<LibraryState | undefined>(() => {
    if (!session || !content) return undefined
    const { pack } = content
    const imports = own.stored.filter((s) => s.id !== HOMEBREW_EDIT_PACK_ID)
    return {
      ...own,
      linked: true,
      library: content.library,
      stored: [...imports, { id: pack.id, name: pack.name, kind: pack.kind, importedAt: '', pack }],
      save: async (next) => {
        if (next.id !== HOMEBREW_EDIT_PACK_ID) return own.save(next)
        session.editHomebrew(diffHomebrew(content, next))
        return next
      },
    }
  }, [own, session, content])

  const party: Party | undefined =
    session && state && rangers && library && content
      ? {
          manager,
          session,
          state,
          library,
          content,
          rangers,
          missingBooks: Object.entries(state.books).flatMap(([id, name]) => (packs.some((p) => p.id === id) ? [] : name)),
          notShared: notShared(contribution, state),
          bring: (records) => session.contribute(records ? { ...usedBy(contribution, records), notes: [], portraits: {} } : contribution),
          leave: async (options) => {
            if (state.joined) {
              const pack = packAfterLeaving(localPack, content, started)
              if (localPack || Object.values(pack).some((v) => Array.isArray(v) && v.length)) await own.save(pack)
              if (started) {
                ownNotes.setNotes(() => state.notes)
                ownNotes.setPortraits(() => state.portraits)
              }
            }
            return manager.leave(options)
          },
        }
      : undefined
  return { manager, party, loaded, invite, setInvite, contribution }
}

function notShared(own: Contribution, s: PartyState): Party['notShared'] {
  const entryOf = (key: string) => key.slice(0, key.lastIndexOf('|'))
  const shared = new Set(Object.keys(s.changes).map(entryOf))
  return {
    entries: Object.keys(own.homebrew).filter((id) => !s.homebrew[id]).length,
    changed: new Set(Object.keys(own.changes).map(entryOf).filter((id) => !shared.has(id))).size,
    notes: own.notes.filter((n) => !s.notes.some((x) => x.id === n.id)).length,
    portraits: Object.keys(own.portraits).filter((k) => !s.portraits[k]).length,
  }
}

/** The secret from an invite link in the address bar. It stays there until the player decides, so a reload keeps it. */
function useInvite() {
  const [invite, set] = useState(() => (manager.available ? secretFrom(location.hash) : undefined))
  useEffect(() => {
    const onHash = () => set(secretFrom(location.hash))
    if (!manager.available) return
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const setInvite = (v: string | undefined) => {
    if (!v && location.hash) history.replaceState(null, '', location.pathname + location.search)
    set(v)
  }
  return [invite, setInvite] as const
}
