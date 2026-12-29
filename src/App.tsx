import { useEffect, useMemo, useState } from 'react'
import { earnedXp } from './engine/campaign.ts'
import { followAliases } from './content/library.ts'
import { CampaignPage } from './ui/CampaignPage.tsx'
import { AppVersion, UpdateBanner } from './ui/AppVersion.tsx'
import { LibraryPage } from './ui/LibraryPage.tsx'
import { ImportBanner } from './ui/PdfImport.tsx'
import { RangersPage } from './ui/rangers/RangersPage.tsx'
import { ScenarioPage } from './ui/ScenarioPage.tsx'
import { settleXp } from './storage/rangers.ts'
import { emptyCampaign, emptyEnemyPortraits, emptyQuickNotes, emptyRangerOrder, emptyScenario } from './storage/table.ts'
import { inOrder, mergeOrder } from './ui/order.ts'
import { MissingContent, PartyBar, PartyPage, WaitingForParty } from './ui/PartyPage.tsx'
import { RulesPage } from './ui/RulesPage.tsx'
import { useLibrary } from './ui/useLibrary.ts'
import { useParty } from './ui/useParty.ts'
import { usePdfImport } from './ui/usePdfImport.ts'
import { useRangers, type RangersState } from './ui/useRangers.ts'
import { useStoredState } from './ui/useStoredState.ts'

type Tab = 'rangers' | 'scenario' | 'campaign' | 'rules' | 'party' | 'library'
const TABS: [Tab, string][] = [
  ['rangers', 'Rangers'],
  ['scenario', 'Scenario'],
  ['campaign', 'Campaign'],
  ['rules', 'Rules'],
  ['party', 'Party'],
  ['library', 'Content'],
]

/** Rangers saved before they followed the campaign log start to, once both are here. */
function useSettledXp(rangers: RangersState | undefined, logXp: number, ready: boolean) {
  useEffect(() => {
    if (!ready || !rangers) return
    for (const r of rangers.rangers) if (r.otherXp === undefined) rangers.update(settleXp(r, logXp), r)
  }, [rangers, logXp, ready])
}

export default function App() {
  const state = useLibrary()
  const pdf = usePdfImport(state)
  const saved = useRangers()
  const [localCampaign, setLocalCampaign, campaignLoading] = useStoredState('campaign', emptyCampaign)
  const [localScenario, setLocalScenario] = useStoredState('currentScenario', emptyScenario)
  const [ownNotes, setOwnNotes, notesLoading] = useStoredState('quickNotes', emptyQuickNotes)
  const [ownPortraits, setOwnPortraits, portraitsLoading] = useStoredState('enemyPortraits', emptyEnemyPortraits)
  // Kept on the device, in a linked party too: every player arranges their own list.
  const [rangerOrder, setRangerOrder, orderLoading] = useStoredState('rangerOrder', emptyRangerOrder)
  const { manager, party, loaded, invite, setInvite, contribution } = useParty(state, {
    notes: ownNotes,
    setNotes: setOwnNotes,
    portraits: ownPortraits,
    setPortraits: setOwnPortraits,
    loading: notesLoading || portraitsLoading,
  })

  // Rangers made before a book was imported can point at sheet entries that the book replaced.
  const ownAliases = state.library.aliases
  const local = useMemo(
    () => ({ rangers: followAliases(saved.rangers, ownAliases), campaign: localCampaign, scenario: followAliases(localScenario, ownAliases) }),
    [saved.rangers, localCampaign, localScenario, ownAliases],
  )

  // In a linked party, the party's data takes the place of the device's own, and its homebrew and
  // changes come on top of the books imported here.
  const library = party ? party.library : state
  const source = party ? party.rangers : saved
  const aliases = library.library.aliases
  const rangers = useMemo(() => ({ ...source, rangers: inOrder(followAliases(source.rangers, aliases), rangerOrder) }), [source, aliases, rangerOrder])
  const savedScenario = party ? party.state.scenario : localScenario
  const scenario = useMemo(() => followAliases(savedScenario, aliases), [savedScenario, aliases])
  const campaign = party ? party.state.campaign : localCampaign
  const setCampaign: typeof setLocalCampaign = party ? (f) => party.session.setCampaign(f) : setLocalCampaign
  const setScenario: typeof setLocalScenario = party ? (f) => party.session.setScenario(f) : setLocalScenario
  const enemyPortraits = party ? party.state.portraits : ownPortraits
  const setEnemyPortraits: typeof setOwnPortraits = party ? (f) => party.session.setPortraits(f) : setOwnPortraits
  const notes = party ? party.state.notes : ownNotes
  const setNotes: typeof setOwnNotes = party ? (f) => party.session.setNotes(f) : setOwnNotes

  const localLogXp = earnedXp(localCampaign)
  const logXp = earnedXp(campaign)
  useSettledXp(saved, localLogXp, !saved.loading && !campaignLoading)
  useSettledXp(party?.rangers, logXp, !!party?.state.joined)

  const [chosen, setTab] = useState<Tab>()
  // An invite opened while the app is running shows as well.
  useEffect(() => {
    const show = () => setTab(undefined)
    window.addEventListener('hashchange', show)
    return () => window.removeEventListener('hashchange', show)
  }, [])
  // Open on an invite, on the rangers when rules are already loaded, otherwise on the library.
  const tab: Tab = chosen ?? (invite ? 'party' : party || state.startedWithRules ? 'rangers' : 'library')
  const tabs = manager.available ? TABS : TABS.filter(([t]) => t !== 'party')

  return (
    <div className="app">
      <header>
        <h1>Rangers of Shadow Deep Companion App</h1>
        <nav className="main-nav">
          {tabs.map(([t, label]) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {pdf.step.step === 'pick' && <UpdateBanner />}
        {tab !== 'library' && <ImportBanner pdf={pdf} onOpen={() => setTab('library')} />}
        {party && tab !== 'party' && <PartyBar party={party} onOpen={() => setTab('party')} />}
        {party?.state.joined && tab !== 'party' && tab !== 'library' && <MissingContent party={party} onImport={() => setTab('library')} />}
        {state.error && <p role="alert">Storage error: {state.error}</p>}
        {state.loading || !loaded || orderLoading ? (
          <p>Loading…</p>
        ) : tab === 'library' ? (
          <LibraryPage state={library} pdf={pdf} enemyPortraits={enemyPortraits} setEnemyPortraits={setEnemyPortraits} />
        ) : tab === 'party' ? (
          <PartyPage
            manager={manager}
            party={party}
            invite={invite}
            setInvite={(v) => {
              setTab('party')
              setInvite(v)
            }}
            local={local}
            contribution={contribution}
            onImport={() => setTab('library')}
            onLeft={async (table) => {
              // The campaign first: the returning rangers count its XP.
              if (table) {
                setLocalCampaign(() => table.campaign)
                setLocalScenario(() => table.scenario)
              }
              await saved.reload()
            }}
          />
        ) : party && !party.state.joined ? (
          <WaitingForParty party={party} />
        ) : tab === 'campaign' ? (
          <CampaignPage state={library} campaign={campaign} setCampaign={setCampaign} linked={!!party} />
        ) : tab === 'rules' ? (
          <RulesPage state={library} notes={notes} setNotes={setNotes} />
        ) : tab === 'scenario' ? (
          <ScenarioPage
            state={library}
            scenario={scenario}
            setScenario={setScenario}
            setCampaign={setCampaign}
            enemyPortraits={enemyPortraits}
          />
        ) : (
          <RangersPage
            library={library}
            rangers={rangers}
            onReorder={(ids) => setRangerOrder((order) => mergeOrder(order, ids))}
            logXp={logXp}
            linked={!!party}
          />
        )}
      </main>
      <footer>
        <AppVersion />
        Unofficial fan-made tool. Rangers of Shadow Deep is by Joseph A. McCullough. This app contains no text, names
        or tables from the books; you supply your own.
      </footer>
    </div>
  )
}
