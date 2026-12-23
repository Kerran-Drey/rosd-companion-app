import { useMemo, useState } from 'react'
import { followAliases } from './content/library.ts'
import { CampaignPage } from './ui/CampaignPage.tsx'
import { AppVersion, UpdateBanner } from './ui/AppVersion.tsx'
import { LibraryPage } from './ui/LibraryPage.tsx'
import { ImportBanner } from './ui/PdfImport.tsx'
import { RangersPage } from './ui/rangers/RangersPage.tsx'
import { ScenarioPage } from './ui/ScenarioPage.tsx'
import { emptyCampaign, emptyEnemyPortraits, emptyQuickNotes, emptyScenario } from './storage/table.ts'
import { RulesPage } from './ui/RulesPage.tsx'
import { useLibrary } from './ui/useLibrary.ts'
import { usePdfImport } from './ui/usePdfImport.ts'
import { useRangers } from './ui/useRangers.ts'
import { useStoredState } from './ui/useStoredState.ts'

type Tab = 'rangers' | 'scenario' | 'campaign' | 'rules' | 'library'
const TABS: [Tab, string][] = [
  ['rangers', 'Rangers'],
  ['scenario', 'Scenario'],
  ['campaign', 'Campaign'],
  ['rules', 'Rules'],
  ['library', 'Content'],
]

export default function App() {
  const state = useLibrary()
  const pdf = usePdfImport(state)
  const saved = useRangers()
  const [campaign, setCampaign] = useStoredState('campaign', emptyCampaign)
  const [savedScenario, setScenario] = useStoredState('currentScenario', emptyScenario)
  const [notes, setNotes] = useStoredState('quickNotes', emptyQuickNotes)
  const [enemyPortraits, setEnemyPortraits] = useStoredState('enemyPortraits', emptyEnemyPortraits)
  // Rangers made before a book was imported can point at sheet entries that the book replaced.
  const aliases = state.library.aliases
  const rangers = useMemo(() => ({ ...saved, rangers: followAliases(saved.rangers, aliases) }), [saved, aliases])
  const scenario = useMemo(() => followAliases(savedScenario, aliases), [savedScenario, aliases])
  const [chosen, setTab] = useState<Tab>()
  // Open on the rangers when rules are already loaded, otherwise on the library.
  const tab: Tab = chosen ?? (state.startedWithRules ? 'rangers' : 'library')

  return (
    <div className="app">
      <header>
        <h1>Rangers of Shadow Deep Companion</h1>
        <nav className="main-nav">
          {TABS.map(([t, label]) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {pdf.step.step === 'pick' && <UpdateBanner />}
        {tab !== 'library' && <ImportBanner pdf={pdf} onOpen={() => setTab('library')} />}
        {state.error && <p role="alert">Storage error: {state.error}</p>}
        {state.loading ? (
          <p>Loading…</p>
        ) : tab === 'library' ? (
          <LibraryPage state={state} pdf={pdf} enemyPortraits={enemyPortraits} setEnemyPortraits={setEnemyPortraits} />
        ) : tab === 'campaign' ? (
          <CampaignPage state={state} campaign={campaign} setCampaign={setCampaign} />
        ) : tab === 'rules' ? (
          <RulesPage state={state} notes={notes} setNotes={setNotes} />
        ) : tab === 'scenario' ? (
          <ScenarioPage
            state={state}
            scenario={scenario}
            setScenario={setScenario}
            setCampaign={setCampaign}
            rangers={rangers}
            enemyPortraits={enemyPortraits}
          />
        ) : (
          <RangersPage library={state} rangers={rangers} />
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
