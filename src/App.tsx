import { useState } from 'react'
import { CampaignPage } from './ui/CampaignPage.tsx'
import { LibraryPage } from './ui/LibraryPage.tsx'
import { useLibrary } from './ui/useLibrary.ts'

type Tab = 'library' | 'campaign'

export default function App() {
  const state = useLibrary()
  const [tab, setTab] = useState<Tab>('library')

  return (
    <div className="app">
      <header>
        <h1>Rangers of Shadow Deep Companion</h1>
        <nav>
          <button aria-pressed={tab === 'library'} onClick={() => setTab('library')}>
            Content
          </button>
          <button aria-pressed={tab === 'campaign'} onClick={() => setTab('campaign')}>
            Campaign
          </button>
        </nav>
      </header>
      <main>
        {state.error && <p role="alert">Storage error: {state.error}</p>}
        {state.loading ? <p>Loading…</p> : tab === 'library' ? <LibraryPage state={state} /> : <CampaignPage state={state} />}
      </main>
      <footer>
        Unofficial fan-made tool. Rangers of Shadow Deep is by Joseph A. McCullough. This app contains no text, names
        or tables from the books; you supply your own.
      </footer>
    </div>
  )
}
