import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { buildLibrary } from '../content/library.ts'
import { partsOf } from '../party/content.ts'
import { secretFrom } from '../party/crypto.ts'
import { PartyManager } from '../party/manager.ts'
import { SYNC_SERVER } from '../party/server.ts'
import type { PartySession, PartyState } from '../party/session.ts'
import type { EnemyPortraits, QuickNotes } from '../storage/table.ts'
import type { LibraryState } from './useLibrary.ts'
import type { RangersState } from './useRangers.ts'

const manager = new PartyManager({ server: SYNC_SERVER, tabs: true })
if (manager.available) void manager.load()

const never = () => () => {}

export interface Party {
  manager: PartyManager
  session: PartySession
  state: PartyState
  /** The library the party plays with, or undefined while it is still on its way. */
  library: LibraryState | undefined
  portraits: EnemyPortraits
  rangers: RangersState
}

/** The linked party this device is in, and the invite link the app was opened with. */
export function useParty(own: LibraryState, content: { notes: QuickNotes; portraits: EnemyPortraits; loading: boolean }) {
  const session = useSyncExternalStore(manager.subscribe, () => manager.session)
  const loaded = useSyncExternalStore(manager.subscribe, () => manager.loaded) || !manager.available
  const state = useSyncExternalStore(session?.subscribe ?? never, () => session?.getState())
  const [invite, setInvite] = useInvite()

  // Tell the party about this device's content. A device without rules tables has nothing complete to share.
  const { stored, builtin, library: ownLibrary } = own
  const { notes, portraits, loading } = content
  const ready = !!session && !own.loading && !loading && !!ownLibrary.rules
  useEffect(() => {
    if (!ready) return
    let live = true
    void partsOf(stored.map((s) => s.pack), notes, portraits).then((parts) => live && manager.setOwnContent(parts))
    return () => {
      live = false
    }
  }, [ready, stored, notes, portraits])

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

  const received = state?.sharesContent ? undefined : state?.content
  const partyLibrary = useMemo(
    () =>
      received && {
        library: buildLibrary([...builtin, ...received.packs]),
        stored: received.packs.map((pack) => ({ id: pack.id, name: pack.name, kind: pack.kind, importedAt: '', pack })),
      },
    [received, builtin],
  )

  const list = state?.rangers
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

  const party: Party | undefined =
    session && state && rangers
      ? {
          manager,
          session,
          state,
          rangers,
          library: state.sharesContent ? own : partyLibrary && { ...own, ...partyLibrary },
          portraits: state.sharesContent ? portraits : (received?.portraits ?? {}),
        }
      : undefined
  return { manager, party, loaded, invite, setInvite }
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
