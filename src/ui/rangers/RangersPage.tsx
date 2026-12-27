import { useCallback, useState } from 'react'
import { computeCompanion } from '../../engine/companion.ts'
import { computeRanger, type RangerBuild } from '../../engine/ranger.ts'
import { syncRareTraits } from '../../engine/rare.ts'
import { detachXp, newRanger, parseRangerJson, rangerToJson, rangerXp, type RangerRecord } from '../../storage/rangers.ts'
import { ConfirmButton } from '../components.tsx'
import { download } from '../util.ts'
import { useDragOrder } from '../useDragOrder.ts'
import type { LibraryState } from '../useLibrary.ts'
import type { RangersState } from '../useRangers.ts'
import { Builder } from './Builder.tsx'
import { CompanionsView } from './CompanionsView.tsx'
import { LevelsView } from './LevelsView.tsx'
import { SheetActions, SheetView } from './SheetView.tsx'
import type { EditorProps } from './shared.ts'
import { Portrait } from '../Portrait.tsx'
import { PrintButton } from '../print/PrintButton.tsx'
import { AllPages } from '../print/SheetPages.tsx'
import { themeStyle } from '../themes.ts'

type View = 'sheet' | 'build' | 'levels' | 'companions'
const VIEWS: [View, string][] = [
  ['sheet', 'Sheet'],
  ['build', 'Build'],
  ['levels', 'Levels'],
  ['companions', 'Companions'],
]

export function RangersPage({
  library,
  rangers,
  onReorder,
  logXp,
  linked,
}: {
  library: LibraryState
  rangers: RangersState
  /** Called with the ranger ids in their new order. */
  onReorder: (ids: string[]) => void
  /** XP from the campaign log, which every ranger gains. */
  logXp: number
  linked: boolean
}) {
  const [openId, setOpenId] = useState<string>()
  const [openCompanion, setOpenCompanion] = useState<number>()
  const [message, setMessage] = useState<string>()
  const [announcement, setAnnouncement] = useState('')
  const order = useDragOrder(rangers.rangers.map((r) => r.id), onReorder, (id, place) => {
    const r = rangers.rangers.find((x) => x.id === id)
    setAnnouncement(`${r?.build.name || 'Unnamed ranger'} moved to place ${place} of ${rangers.rangers.length}.`)
  })
  const lib = library.library
  const rules = lib.rules

  if (!rules) {
    return (
      <section>
        <h2>Rangers</h2>
        <p>Load your rules tables in the Content tab first. Build points, XP costs and slots come from your own rulebook.</p>
      </section>
    )
  }

  const open = rangers.rangers.find((r) => r.id === openId)
  if (open) {
    return (
      <RangerEditor
        key={open.id}
        record={open}
        library={library}
        rangers={rangers}
        logXp={logXp}
        openCompanion={openCompanion}
        onClose={() => {
          setOpenId(undefined)
          setOpenCompanion(undefined)
        }}
      />
    )
  }

  async function create() {
    const r = newRanger('')
    await rangers.add(r)
    setOpenId(r.id)
  }

  async function importFile(file: File) {
    try {
      const r = parseRangerJson(await file.text())
      await rangers.add(r)
      setMessage(`Imported ${r.build.name || 'a ranger'}.`)
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <section>
      <h2>Rangers</h2>
      <div className="importers">
        <button type="button" className="primary" onClick={() => void create()}>
          New ranger
        </button>
        <label className="file">
          <span>Import ranger (.json)</span>
          <input
            type="file"
            accept=".json,application/json,application/octet-stream,text/plain"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {message && <p role="status">{message}</p>}
      {rangers.error && <p role="alert">Storage error: {rangers.error}</p>}
      {rangers.loading ? (
        <p>Loading…</p>
      ) : rangers.rangers.length === 0 ? (
        <p className="muted">No rangers yet. Start one with New ranger.</p>
      ) : (
        <ul className={order.dragging ? 'packs reordering' : 'packs'}>
          {rangers.rangers.map((r) => {
            const s = computeRanger(r.build, { players: r.players, campaignXp: rangerXp(r, logXp) }, lib, rules)
            const item = order.item(r.id)
            return (
              <li
                key={r.id}
                ref={item.ref}
                className={`ranger-card themed${order.dragging === r.id ? ' dragged' : ''}`}
                style={{ ...themeStyle(r.theme), ...item.style }}
              >
                {rangers.rangers.length > 1 && (
                  <button
                    type="button"
                    className="drag-handle"
                    aria-label={`Move ${r.build.name || 'unnamed ranger'}`}
                    title="Drag to reorder, or use the up and down arrow keys"
                    {...order.handle(r.id)}
                  >
                    <svg viewBox="0 0 12 20" width="12" height="20" fill="currentColor" aria-hidden>
                      {[4, 10, 16].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
                    </svg>
                  </button>
                )}
                <button type="button" className="ranger-open" onClick={() => setOpenId(r.id)}>
                  <Portrait src={r.portrait} name={r.build.name} size={48} />
                  <span className="ranger-open-text">
                  <strong>{r.build.name || 'Unnamed ranger'}</strong>
                  <span className="muted">
                    Level {s.level}
                    {s.className ? ` · ${s.className}` : ''}
                    {r.companions.length ? ` · ${r.companions.length} companion${r.companions.length === 1 ? '' : 's'}` : ''}
                  </span>
                  </span>
                </button>
                <div className="actions">
                  <button type="button" onClick={() => download(`${(r.build.name || 'ranger').replace(/[^a-z0-9]+/gi, '-')}.ranger.json`, rangerToJson(detachXp(r, logXp)))}>
                    Export
                  </button>
                  <ConfirmButton onConfirm={() => void rangers.remove(r.id)}>Delete</ConfirmButton>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      {rangers.rangers.some((r) => r.companions.length > 0) && (
        <>
          <h3>Companions</h3>
          <ul className="packs">
            {rangers.rangers.flatMap((r) =>
              r.companions.map((c, n) => {
                const cs = computeCompanion(c, lib, rules)
                const health = typeof cs.stats.health === 'number' ? cs.stats.health : undefined
                const name = c.name || cs.companion?.name || 'Companion'
                return (
                  <li key={`${r.id}-${n}`} className="ranger-card themed" style={themeStyle(c.theme ?? r.theme)}>
                    <button
                      type="button"
                      className="ranger-open"
                      onClick={() => {
                        setOpenCompanion(n)
                        setOpenId(r.id)
                      }}
                    >
                      <Portrait src={c.portrait} name={name} size={40} />
                      <span className="ranger-open-text">
                        <strong>{name}</strong>
                        <span className="muted">
                          {c.name && cs.companion ? `${cs.companion.name} · ` : ''}
                          {r.build.name || 'Unnamed ranger'}
                          {health !== undefined ? ` · Health ${health - c.wounds}/${health}` : ''}
                          {c.progressionPoints ? ` · ${c.progressionPoints} PP` : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              }),
            )}
          </ul>
        </>
      )}
      <p className="muted">{linked ? 'These rangers belong to the linked party, and every member can change them.' : 'Rangers are saved on this device.'} A ranger file holds only ids and your choices, so it is safe to share.</p>
      {rangers.rangers.length > 0 && (
        <PrintButton
          label="Print all Sheets"
          title="All sheets and cards"
          render={() => <AllPages rangers={rangers.rangers} {...{ lib, rules, logXp }} />}
        />
      )}
    </section>
  )
}

function RangerEditor({
  record,
  library,
  rangers,
  logXp,
  openCompanion,
  onClose,
}: {
  record: RangerRecord
  library: LibraryState
  rangers: RangersState
  logXp: number
  openCompanion?: number
  onClose: () => void
}) {
  const [view, setView] = useState<View>(openCompanion !== undefined ? 'companions' : record.build.name ? 'sheet' : 'build')
  const lib = library.library
  const rules = lib.rules!
  const { update } = rangers
  const setRecord = useCallback(
    (f: (r: RangerRecord) => RangerRecord) => {
      const next = f(record)
      update(next.build === record.build ? next : { ...next, build: syncRareTraits(record.build, next.build, lib) }, record)
    },
    [update, record, lib],
  )
  const setBuild = useCallback(
    (f: (b: RangerBuild) => RangerBuild) => update({ ...record, build: syncRareTraits(record.build, f(record.build), lib) }, record),
    [update, record, lib],
  )
  const sheet = computeRanger(record.build, { players: record.players, campaignXp: rangerXp(record, logXp) }, lib, rules)
  const props: EditorProps = { record, sheet, lib, rules, logXp, setRecord, setBuild }

  return (
    <section className="editor themed" style={themeStyle(record.theme)}>
      <div className="editor-head">
        <button type="button" onClick={onClose} aria-label="Back to rangers">
          ‹ Rangers
        </button>
        <div className="editor-title">
          <h2>{record.build.name || 'New ranger'}</h2>
          <span className="muted">
            Level {sheet.level}
            {sheet.className ? ` · ${sheet.className}` : ''}
          </span>
        </div>
      </div>
      <nav className="tabs" aria-label="Ranger views">
        {VIEWS.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
            {label}
          </button>
        ))}
      </nav>
      {view === 'sheet' && (
        <>
          <SheetView {...props} />
          <SheetActions {...props} />
        </>
      )}
      {view === 'build' && <Builder {...props} />}
      {view === 'levels' && <LevelsView {...props} />}
      {view === 'companions' && <CompanionsView {...props} openIndex={openCompanion} />}
    </section>
  )
}
