import { useState } from 'react'
import { importDatabaseCsv, type ImportReport } from '../content/database-import.ts'
import { importGmCsv } from '../content/gm-import.ts'
import { packToJson, parsePackJson } from '../content/pack-file.ts'
import { describeSetup, missingParts } from '../content/pack-check.ts'
import { HOMEBREW_EDIT_PACK_ID } from '../content/homebrew-edit.ts'
import { TABLES, type TableName } from '../content/schema.ts'
import { addToPack, isOwn } from '../party/content.ts'
import type { EnemyPortraits } from '../storage/table.ts'
import { EnemyPortraitsView } from './EnemyPortraitsView.tsx'
import { HomebrewEditor } from './homebrew/HomebrewEditor.tsx'
import { APP_VERSION } from './AppVersion.tsx'
import { AppearanceView } from './AppearanceView.tsx'
import { BackupView } from './BackupView.tsx'
import { counts, TABLE_LABELS } from './labels.ts'
import { ImportBanner, PdfImport } from './PdfImport.tsx'
import type { LibraryState } from './useLibrary.ts'
import type { PdfImportState } from './usePdfImport.ts'

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export function LibraryPage({
  state,
  pdf,
  enemyPortraits,
  setEnemyPortraits,
}: {
  state: LibraryState
  pdf: PdfImportState
  enemyPortraits: EnemyPortraits
  setEnemyPortraits: (f: (p: EnemyPortraits) => EnemyPortraits) => void
}) {
  const [report, setReport] = useState<ImportReport>()
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'library' | 'homebrew' | 'portraits' | 'appearance'>('library')

  async function onCsv(file: File) {
    setBusy(true)
    setMessage(undefined)
    try {
      const text = await file.text()
      // The GM tab's export carries the Quick References area instead of the Database columns.
      const gm = await importGmCsv(text)
      if (gm) {
        setReport(undefined)
        await state.save(gm)
        setMessage(`Imported ${gm.quickRules.length} quick references from ${file.name}. They are on the Rules tab.`)
        return
      }
      const { pack, report } = await importDatabaseCsv(text, { packName: `Database tab (${file.name})` })
      setReport(report)
      if (report.issues.some((i) => i.table === 'sheet')) {
        setMessage('Nothing was saved.')
      } else {
        // A re-import replaces the pack with the same id: keep the rules tables it held.
        const previous = state.stored.find((x) => x.id === pack.id)?.pack
        const kept = !pack.rules && previous?.rules
        await state.save(kept ? { ...pack, rules: previous.rules } : pack)
        setMessage(`Imported ${file.name}.${kept ? ' Your rules tables were kept.' : ''}${pack.enemies.length ? '' : ' It has no enemies: check that the export holds the enemy columns of the Database tab.'}`)
      }
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  async function onJson(file: File) {
    setBusy(true)
    setReport(undefined)
    try {
      const pack = parsePackJson(await file.text())
      const current = state.linked && pack.id === HOMEBREW_EDIT_PACK_ID && state.stored.find((s) => s.id === pack.id)?.pack
      // The party's homebrew stays, and the file's comes with it.
      await state.save(current ? addToPack(current, pack) : pack)
      const known = (t: TableName, id: string) => isOwn(id) || state.library.tables[t].all.some((e) => e.id === id)
      const left = current ? TABLES.flatMap((t) => pack[t].filter((e) => !known(t, e.id))).length : 0
      setMessage(`Imported ${pack.name}.${left ? ` ${left} changed entries were left out, because the book they belong to is not on this device.` : ''}`)
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const lib = state.library
  const viewNav = (
    <>
    {state.linked && (
      <p className="card">
        You're in a linked party. Homebrew, changes to imported entries and enemy portraits reach every player, and each of
        them can edit these too. Books and files you import stay on this device: every player imports their own.
      </p>
    )}
    <nav className="steps content-views" aria-label="Content views">
      <button type="button" aria-pressed={view === 'library'} onClick={() => setView('library')}>
        Library
      </button>
      <button type="button" aria-pressed={view === 'homebrew'} onClick={() => setView('homebrew')}>
        Homebrew
      </button>
      <button type="button" aria-pressed={view === 'portraits'} onClick={() => setView('portraits')}>
        Enemy portraits
      </button>
      <button type="button" aria-pressed={view === 'appearance'} onClick={() => setView('appearance')}>
        Appearance
      </button>
    </nav>
    </>
  )
  if (view === 'portraits')
    return (
      <section>
        {viewNav}
        <ImportBanner pdf={pdf} onOpen={() => setView('library')} />
        <EnemyPortraitsView state={state} portraits={enemyPortraits} setPortraits={setEnemyPortraits} />
      </section>
    )
  if (view === 'appearance')
    return (
      <section>
        {viewNav}
        <ImportBanner pdf={pdf} onOpen={() => setView('library')} />
        <AppearanceView />
      </section>
    )
  if (view === 'homebrew')
    return (
      <section>
        {viewNav}
        <ImportBanner pdf={pdf} onOpen={() => setView('library')} />
        <HomebrewEditor state={state} />
      </section>
    )
  return (
    <section>
      {viewNav}
      <h2>Content library</h2>
      <p className="lede">
        The app ships no book content. Add your own: import your rulebook PDFs, export the Database tab of your sheet as
        CSV, or load a content pack or rules tables file. What you import stays on this device. Where a rulebook and a sheet
        differ, the rulebook wins.
      </p>

      <PdfImport state={state} pdf={pdf} />

      <div className="importers">
        <label className="file">
          <span>Import Database or GM tab (.csv)</span>
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onCsv(f)
              e.target.value = ''
            }}
          />
        </label>
        <label className="file">
          <span>Import pack or rules tables (.json)</span>
          <input
            type="file"
            accept=".json,application/json,application/octet-stream,text/plain"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onJson(f)
              e.target.value = ''
            }}
          />
        </label>
      </div>

      {message && <p role="status">{message}</p>}
      {report && (
        <div className="report">
          <ul className="counts">
            {TABLES.map((t) => (
              <li key={t}>
                <strong>{report.counts[t]}</strong> {TABLE_LABELS[t]}
              </li>
            ))}
          </ul>
          {report.issues.length > 0 && (
            <details open>
              <summary>{report.issues.length} things to check</summary>
              <ul>
                {report.issues.map((i, n) => (
                  <li key={n}>
                    {i.row ? `Row ${i.row}: ` : ''}
                    {i.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <h3>Loaded</h3>
      <p>
        Rules tables:{' '}
        {lib.rules ? <strong>loaded{lib.rules.source ? ` (${lib.rules.source})` : ''}</strong> : <strong>missing</strong>}
        . The calculators need them.
      </p>
      <ul className="packs">
        {state.builtin.map((p) => (
          <li key={p.id}>
            <div>
              <strong>{p.name}</strong> <span className="tag">built in</span>
              <div className="muted">{counts(p)}</div>
            </div>
          </li>
        ))}
        {state.stored.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <div className="muted">
                {counts(s.pack)} · {s.importedAt ? `imported ${new Date(s.importedAt).toLocaleString()}` : 'shared with your party'}
              </div>
              {missingParts(s.pack).length > 0 && (
                <div className="warn">
                  No {missingParts(s.pack).join(' and no ')} in this import. Import the {s.pack.kind === 'pdf' ? 'PDF' : 'file'} again.
                </div>
              )}
            </div>
            <div className="actions">
              <button onClick={() => download(`${s.id.replace(/[^a-z0-9]+/gi, '-')}.pack.json`, packToJson(s.pack))}>
                Back up
              </button>
              {s.importedAt && (
                <button className="danger" onClick={() => void state.remove(s.id)}>
                  Remove
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {state.stored.length === 0 && <p>Nothing imported yet.</p>}
      <CopyDetails state={state} />
      <BackupView />

      <h3>Browse</h3>
      {TABLES.map((t) => {
        const entries = lib.tables[t].all
        if (entries.length === 0) return null
        return (
          <details key={t}>
            <summary>
              {TABLE_LABELS[t]} ({entries.length})
            </summary>
            <ul className="entries">
              {entries.map((e) => (
                <li key={e.id}>
                  <strong>{e.name}</strong>
                  {e.description && <div className="muted">{e.description}</div>}
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </section>
  )
}

/** Something to paste into a message when an import looks wrong: counts and versions, no book content. */
function CopyDetails({ state }: { state: LibraryState }) {
  const [text, setText] = useState<string>()
  const [copied, setCopied] = useState(false)
  async function copy() {
    const details = describeSetup({
      version: APP_VERSION,
      browser: navigator.userAgent,
      installed: window.matchMedia('(display-mode: standalone)').matches,
      packs: state.stored,
      totals: { enemies: state.library.tables.enemies.all.length, rules: state.library.quickRules.length },
    })
    setText(details)
    try {
      await navigator.clipboard.writeText(details)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div>
      <p className="muted">Something missing? Copy the app version and these counts to send along. No book content is included.</p>
      <button type="button" onClick={() => void copy()}>
        Copy app details
      </button>
      {text && (
        <>
          <p role="status">{copied ? 'Copied.' : 'Select the text below to copy it.'}</p>
          <pre className="details">{text}</pre>
        </>
      )}
    </div>
  )
}
