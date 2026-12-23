import { useState } from 'react'
import { TABLES, type TableName } from '../content/schema.ts'
import type { BookImport, BookIssue } from '../pdf/import-book.ts'
import { applyReview, compareWithLibrary, type Difference, type ReviewEdits } from '../pdf/review.ts'
import { STAT_LABELS, type StatKey } from '../engine/types.ts'
import { TABLE_LABELS } from './labels.ts'
import type { LibraryState } from './useLibrary.ts'

type Step =
  | { step: 'pick'; message?: string }
  | { step: 'read'; done: number; total: number }
  | { step: 'review'; book: BookImport; differences: Difference[] }

/** Import a rulebook PDF: pick it, wait while it is read on the device, check the result, save. */
export function PdfImport({ state }: { state: LibraryState }) {
  const [step, setStep] = useState<Step>({ step: 'pick' })

  async function read(file: File) {
    setStep({ step: 'read', done: 0, total: 0 })
    try {
      // pdf.js and the book reader are only loaded when they are needed.
      const [{ readPdfFile }, { importBook }] = await Promise.all([import('../pdf/open-pdf.ts'), import('../pdf/import-book.ts')])
      const pages = await readPdfFile(file, (done, total) => setStep({ step: 'read', done, total }))
      const book = await importBook(pages, { library: state.library })
      setStep({ step: 'review', book, differences: compareWithLibrary(book.pack, state.library) })
    } catch (e) {
      setStep({ step: 'pick', message: `Could not import ${file.name}: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  if (step.step === 'review') {
    return (
      <Review
        key={step.book.pack.createdAt}
        book={step.book}
        differences={step.differences}
        needsCore={!step.book.pack.rules && !state.stored.some((p) => p.id === 'pdf:core')}
        onCancel={() => setStep({ step: 'pick', message: 'Nothing was saved.' })}
        onSave={async (edits) => {
          await state.save(applyReview(step.book.pack, edits))
          setStep({ step: 'pick', message: `Saved ${step.book.recipe.label}.` })
        }}
      />
    )
  }
  const reading = step.step === 'read'
  return (
    <div className="card">
      <h3>Import a rulebook</h3>
      <p className="muted">
        Pick the PDF of your own Deluxe Edition first, then A Gathering of Heroes. The PDF is read on this device. It is
        not uploaded, and the app keeps only the entries it finds.
      </p>
      <label className="file">
        <span>{reading ? 'Reading…' : 'Choose a PDF'}</span>
        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={reading}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void read(f)
            e.target.value = ''
          }}
        />
      </label>
      {reading && (
        <>
          <progress value={step.done} max={step.total || 1} aria-label="Reading the PDF" />
          <p className="muted">{step.total ? `Page ${step.done} of ${step.total}` : 'Opening the PDF'}</p>
        </>
      )}
      {step.step === 'pick' && step.message && <p role="status">{step.message}</p>}
    </div>
  )
}

function Review({
  book,
  differences,
  needsCore,
  onSave,
  onCancel,
}: {
  book: BookImport
  differences: Difference[]
  needsCore: boolean
  onSave: (edits: ReviewEdits) => Promise<void>
  onCancel: () => void
}) {
  const [edits, setEdits] = useState<ReviewEdits>({ leaveOut: new Set(), stats: new Map() })
  const [saving, setSaving] = useState(false)
  const { pack, issues, recipe } = book

  const setStat = (id: string, key: StatKey, value: number | null) =>
    setEdits((e) => ({ ...e, stats: new Map(e.stats).set(id, { ...e.stats.get(id), [key]: value }) }))
  const setLeftOut = (id: string, out: boolean) =>
    setEdits((e) => {
      const leaveOut = new Set(e.leaveOut)
      if (out) leaveOut.add(id)
      else leaveOut.delete(id)
      return { ...e, leaveOut }
    })

  return (
    <div className="card">
      <h3>Check {recipe.label}</h3>
      <ul className="counts">
        {TABLES.filter((t) => pack[t].length || recipe.expected[t]).map((t) => (
          <li key={t}>
            <strong>{pack[t].length}</strong> {TABLE_LABELS[t]}
          </li>
        ))}
        {pack.rules && <li>Rules tables</li>}
        {pack.quickRules.length > 0 && (
          <li>
            <strong>{pack.quickRules.length}</strong> Rules sections
          </li>
        )}
      </ul>
      {needsCore && (
        <p role="alert">
          This book builds on the Deluxe Edition. You can save it now, but import the Deluxe Edition as well: the
          calculators need it, and some class abilities are only recognised after it.
        </p>
      )}
      {issues.length === 0 ? (
        <p>Everything was read.</p>
      ) : (
        <>
          <h4>{issues.length === 1 ? '1 thing needs a look' : `${issues.length} things need a look`}</h4>
          <ul className="review">
            {issues.map((i, n) => (
              <li key={n}>
                <IssueRow issue={i} book={book} edits={edits} setStat={setStat} setLeftOut={setLeftOut} />
              </li>
            ))}
          </ul>
        </>
      )}
      {differences.length > 0 && (
        <details>
          <summary>What the book changes ({differences.length})</summary>
          <p className="muted">The book wins over what you had before. Descriptions are replaced by the book’s as well.</p>
          <ul>
            {differences.map((d) => (
              <li key={`${d.table}:${d.name}`}>
                <strong>{d.name}</strong>: {d.changes.join('; ')}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={saving}
          onClick={() => {
            setSaving(true)
            void onSave(edits).finally(() => setSaving(false))
          }}
        >
          Save
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function IssueRow({
  issue,
  book,
  edits,
  setStat,
  setLeftOut,
}: {
  issue: BookIssue
  book: BookImport
  edits: ReviewEdits
  setStat: (id: string, key: StatKey, value: number | null) => void
  setLeftOut: (id: string, out: boolean) => void
}) {
  const { id, stats } = issue
  const entry =
    id && issue.table !== 'rules' ? (book.pack[issue.table as TableName] as { id: string }[]).find((e) => e.id === id) : undefined
  const values = entry && 'stats' in entry ? (entry.stats as Record<StatKey, number | null>) : undefined
  return (
    <>
      <span>{issue.message}</span>
      {id && entry && (
        <div className="review-fix">
          {values &&
            stats?.map((k) => (
              <label key={k}>
                {STAT_LABELS[k]}
                <input
                  type="number"
                  inputMode="numeric"
                  value={edits.stats.get(id)?.[k] ?? (edits.stats.get(id)?.[k] === null ? '' : (values[k] ?? ''))}
                  onChange={(e) => setStat(id, k, e.target.value === '' ? null : Number(e.target.value))}
                />
              </label>
            ))}
          <label className="toggle">
            <input type="checkbox" checked={edits.leaveOut.has(id)} onChange={(e) => setLeftOut(id, e.target.checked)} />
            Leave this entry out
          </label>
        </div>
      )}
    </>
  )
}
