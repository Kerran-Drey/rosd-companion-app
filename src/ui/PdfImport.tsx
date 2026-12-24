import { missingParts } from '../content/pack-check.ts'
import { TABLES, type TableName } from '../content/schema.ts'
import { STAT_LABELS, type StatKey } from '../engine/types.ts'
import type { BookImport, BookIssue } from '../pdf/import-book.ts'
import type { ReviewEdits } from '../pdf/review.ts'
import { TABLE_LABELS } from './labels.ts'
import type { LibraryState } from './useLibrary.ts'
import type { ImportStep, PdfImportState } from './usePdfImport.ts'

/** Import a rulebook PDF: pick it, wait while it is read on the device, check the result, save. */
export function PdfImport({ state, pdf }: { state: LibraryState; pdf: PdfImportState }) {
  const { step } = pdf
  if (step.step === 'review') {
    return <Review review={step} pdf={pdf} needsCore={!step.book.pack.rules && !state.stored.some((p) => p.id === 'pdf:core')} />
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
            if (f) void pdf.read(f)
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
      {step.step === 'pick' && step.message && <p role={step.failed ? 'alert' : 'status'}>{step.message}</p>}
    </div>
  )
}

/** Shown outside the Library: a book that is still being read or checked is not in the app yet. */
export function ImportBanner({ pdf, onOpen }: { pdf: PdfImportState; onOpen: () => void }) {
  const { step } = pdf
  if (step.step === 'pick') return null
  return (
    <div className="card banner" role="status">
      <span>
        {step.step === 'read'
          ? 'Your PDF is still being read.'
          : `${step.book.recipe.label} is not saved yet. Its enemies, rules and other entries appear after you save.`}
      </span>
      <button type="button" className={step.step === 'review' ? 'primary' : undefined} onClick={onOpen}>
        {step.step === 'read' ? 'Show' : 'Check and save'}
      </button>
    </div>
  )
}

function Review({ review, pdf, needsCore }: { review: Extract<ImportStep, { step: 'review' }>; pdf: PdfImportState; needsCore: boolean }) {
  const { book, differences, edits, error } = review
  const saving = !!review.saving
  const setEdits = pdf.edit
  const { pack, issues, recipe } = book
  const missing = missingParts(pack)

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
      <p>
        <strong>Not saved yet.</strong> This is what was found. Save it to use it.
      </p>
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
      {missing.length > 0 && (
        <p role="alert">
          No {missing.join(' and no ')} were found in this PDF. Your printing may be laid out differently.
        </p>
      )}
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
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={saving}
          onClick={() => void pdf.save()}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" disabled={saving} onClick={pdf.cancel}>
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
