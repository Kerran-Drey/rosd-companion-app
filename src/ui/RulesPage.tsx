import { useState } from 'react'
import { packToJson } from '../content/pack-file.ts'
import { contentPackSchema } from '../content/schema.ts'
import { carryOver } from '../party/content.ts'
import type { QuickNotes } from '../storage/table.ts'
import { ConfirmButton } from './components.tsx'
import type { LibraryState } from './useLibrary.ts'
import { download } from './util.ts'

type Note = QuickNotes[number]
interface Row {
  id: string
  section: string
  title: string
  body: string
  rows?: string[][]
  page?: number
  /** Set for the player's own notes, which can be edited here. */
  own: boolean
  from?: string
}

const newId = () => globalThis.crypto?.randomUUID?.() ?? `n-${Date.now()}-${Math.random().toString(36).slice(2)}`

/**
 * Quick rules: short reminders of how the game plays. The app ships none;
 * they come from the player's packs (a rulebook PDF, the sheet's GM tab or its
 * Quick Rule columns) or are typed in here.
 */
export function RulesPage({
  state,
  notes,
  setNotes,
}: {
  state: LibraryState
  notes: QuickNotes
  setNotes: (f: (n: QuickNotes) => QuickNotes) => void
}) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Note>()
  /** The note as it was when the form opened. */
  const [opened, setOpened] = useState<Note>()
  const packNames = new Map([...state.builtin, ...state.stored.map((s) => s.pack)].map((p) => [p.id, p.name]))

  const outdated = state.stored.filter((s) => s.pack.kind === 'pdf' && s.pack.quickRules.length === 0)

  const rows: Row[] = [
    ...state.library.quickRules.map((q) => ({ ...q, page: q.source.page, own: false, from: packNames.get(q.source.pack) })),
    ...notes.map((n) => ({ ...n, own: true })),
  ]
  const q = query.trim().toLowerCase()
  const shown = q ? rows.filter((r) => `${r.section} ${r.title} ${r.body}`.toLowerCase().includes(q)) : rows
  const sections = [...new Set(shown.map((r) => r.section || 'General'))]
  const allSections = [...new Set(rows.map((r) => r.section).filter(Boolean))]

  function save(n: Note) {
    if (!n.title.trim()) return
    setNotes((list) => (list.some((x) => x.id === n.id) ? list.map((x) => (x.id === n.id ? carryOver(x, opened?.id === n.id ? opened : x, n) : x)) : [...list, n]))
    setEditing(undefined)
  }

  function exportNotes() {
    const pack = contentPackSchema.parse({
      format: 'rosd-companion/content-pack@1',
      id: 'personal:quick-rules',
      name: 'My quick rules',
      kind: 'personal',
      createdAt: new Date().toISOString(),
      quickRules: notes.map((n) => ({ ...n, source: { pack: 'personal:quick-rules' } })),
    })
    download('my-quick-rules.pack.json', packToJson(pack))
  }

  return (
    <section className="stack">
      <h2>Quick rules</h2>
      {outdated.map((p) => (
        <p key={p.id} className="card">
          Import the {p.name} PDF again in the Content tab to add its rules here. It was imported before the app could
          read them.
        </p>
      ))}
      {rows.length === 0 ? (
        <div className="card">
          <p>
            No rules yet. The app ships none, because they come from the books. Import your rulebook PDF in the Content
            tab to fill this page. To bring in your sheet's Quick References, open the GM tab in Google Sheets, choose File › Download › Comma-separated values, and import that
            file in the Content tab.
          </p>
          <p>You can also type your own below, or add these three columns to your Database tab:</p>
          <p>
            <code>Quick Rule Section</code>, <code>Quick Rule</code> and <code>Quick Rule Text</code>
          </p>
          <p className="muted">One rule per row. A blank section keeps the one above it.</p>
        </div>
      ) : (
        <input type="search" placeholder="Search rules" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}

      {sections.map((sec) => (
        <div key={sec}>
          <h3>{sec}</h3>
          <div className="rules">
            {shown
              .filter((r) => (r.section || 'General') === sec)
              .map((r) =>
                editing?.id === r.id ? (
                  <NoteForm key={r.id} note={editing} sections={allSections} onChange={setEditing} onSave={save} onCancel={() => setEditing(undefined)} />
                ) : (
                  <details key={r.id} className="rule" open={!!q}>
                    <summary>{r.title}</summary>
                    {r.rows ? <RuleTable rows={r.rows} /> : r.body && <p className="rule-body">{r.body}</p>}
                    <div className="row">
                      <span className="muted">
                        {r.own ? state.linked ? 'Party note' : 'Your note' : r.from}
                        {r.page ? ` · p. ${r.page}` : ''}
                      </span>
                      {r.own && (
                        <span className="actions">
                          <button type="button" onClick={() => {
                              const note = { id: r.id, section: r.section, title: r.title, body: r.body }
                              setOpened(note)
                              setEditing(note)
                            }}>
                            Edit
                          </button>
                          <ConfirmButton onConfirm={() => setNotes((list) => list.filter((x) => x.id !== r.id))}>Delete</ConfirmButton>
                        </span>
                      )}
                    </div>
                  </details>
                ),
              )}
          </div>
        </div>
      ))}
      {q && shown.length === 0 && <p className="muted">No matches.</p>}

      {editing && !notes.some((n) => n.id === editing.id) ? (
        <NoteForm note={editing} sections={allSections} onChange={setEditing} onSave={save} onCancel={() => setEditing(undefined)} />
      ) : (
        <div className="actions wrap">
          <button type="button" className="primary" onClick={() => setEditing({ id: newId(), section: '', title: '', body: '' })}>
            Add a rule note
          </button>
          {notes.length > 0 && (
            <button type="button" onClick={exportNotes}>
              Export my notes
            </button>
          )}
        </div>
      )}
      <p className="muted">{state.linked ? 'Notes belong to the linked party, and every player can edit them.' : 'Your notes are saved on this device.'} Export them as a pack to load them on another device from the Content tab.</p>
    </section>
  )
}

function NoteForm({
  note,
  sections,
  onChange,
  onSave,
  onCancel,
}: {
  note: Note
  sections: string[]
  onChange: (n: Note) => void
  onSave: (n: Note) => void
  onCancel: () => void
}) {
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ ...note, section: note.section.trim(), title: note.title.trim() })
      }}
    >
      <label>
        Section
        <input list="rule-sections" placeholder="For example Movement" value={note.section} onChange={(e) => onChange({ ...note, section: e.target.value })} />
        <datalist id="rule-sections">
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      <label>
        Title
        <input required value={note.title} onChange={(e) => onChange({ ...note, title: e.target.value })} />
      </label>
      <label>
        Text
        <textarea rows={5} value={note.body} onChange={(e) => onChange({ ...note, body: e.target.value })} />
      </label>
      <div className="actions">
        <button type="submit" className="primary">
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** A reference box as a table; a row with one cell spans the whole width. */
function RuleTable({ rows }: { rows: string[][] }) {
  const width = Math.max(...rows.map((r) => r.length))
  if (width <= 1) {
    return (
      <div className="rule-body">
        {rows.map((r, i) => (
          <p key={i}>{r[0]}</p>
        ))}
      </div>
    )
  }
  return (
    <div className="rule-table">
      <table>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} colSpan={r.length === 1 ? width : j === r.length - 1 ? width - r.length + 1 : 1}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
