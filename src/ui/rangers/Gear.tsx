import { hasHook } from '../../content/library.ts'
import { slotLabels } from '../../engine/slots.ts'
import { Picker, Stepper } from '../components.tsx'
import { byName, itemTags, toEntry, type EditorProps } from './shared.ts'

/**
 * The ranger's item slots: reorder, remove and add items, with uses left on
 * the sheet. Spent uses follow their item when it moves or another is removed.
 */
export function GearEditor({ record, sheet, lib, setRecord, atTable }: EditorProps & { atTable: boolean }) {
  const b = record.build
  const play = record.play
  const s = sheet.slots
  const labels = slotLabels(b.items.map((id) => lib.tables.items.byId.get(id)), s.total)
  const spent = (n: number) => play.usesSpent[n] ?? 0
  const entries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))

  const setItems = (items: string[], usesSpent: number[]) =>
    setRecord((r) => ({ ...r, build: { ...r.build, items }, play: { ...r.play, usesSpent } }))
  const uses = () => b.items.map((_, n) => spent(n))
  const move = (n: number, d: number) => {
    const m = n + d
    if (m < 0 || m >= b.items.length) return
    const items = [...b.items]
    const u = uses()
    ;[items[n], items[m]] = [items[m], items[n]]
    ;[u[n], u[m]] = [u[m], u[n]]
    setItems(items, u)
  }
  const remove = (n: number) => setItems(b.items.filter((_, k) => k !== n), uses().filter((_, k) => k !== n))
  const add = (id: string) => setItems([...b.items, id], [...uses(), 0])
  const setSpent = (n: number, v: number) => {
    const u = uses()
    u[n] = v
    setRecord((r) => ({ ...r, play: { ...r.play, usesSpent: u } }))
  }
  const setBuildNum = (key: 'knivesInBelt' | 'scrollsInBag', v: number) => setRecord((r) => ({ ...r, build: { ...r.build, [key]: v } }))

  const hasBelt = sheet.items.some((i) => hasHook(i, 'throwingKnifeBelt'))
  const hasBag = sheet.items.some((i) => hasHook(i, 'scrollBag'))
  const picker = <Picker entries={entries} selected={b.items} addOnly onToggle={add} placeholder="Search items to add" />

  return (
    <div className="stack">
      <p className={s.taken > s.total ? 'over' : 'muted'}>
        {s.taken} of {s.total} item slots used.
      </p>
      <ol className="slots">
        {b.items.map((id, n) => {
          const item = lib.tables.items.byId.get(id)
          const max = atTable ? item?.maxUses : undefined
          const left = max ? max - spent(n) : 0
          return (
            <li key={`${id}-${n}`} data-slot={labels[n].label} className={labels[n].over ? 'over' : undefined}>
              <details>
                <summary>
                  {item?.name ?? 'Unknown item'}
                  {item &&
                    itemTags(item).map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                </summary>
                {item?.description && <p className="muted">{item.description}</p>}
              </details>
              {max ? (
                <span className="uses" aria-label={`${left} of ${max} uses left`}>
                  {Array.from({ length: max }, (_, u) => (
                    <button
                      key={u}
                      type="button"
                      className={u < left ? 'pip' : 'pip spent'}
                      aria-label={u < left ? `Spend use ${u + 1}` : `Restore use ${u + 1}`}
                      onClick={() => setSpent(n, u < left ? max - u : max - u - 1)}
                    />
                  ))}
                </span>
              ) : null}
              <span className="actions">
                <button type="button" aria-label="Move up" disabled={n === 0} onClick={() => move(n, -1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" disabled={n === b.items.length - 1} onClick={() => move(n, 1)}>
                  ↓
                </button>
                <button type="button" className="danger" aria-label="Remove" onClick={() => remove(n)}>
                  ×
                </button>
              </span>
            </li>
          )
        })}
        {labels.slice(b.items.length).map(({ label }) => (
          <li key={label} data-slot={label} className="slot-empty">
            <span className="muted">Empty</span>
          </li>
        ))}
        {b.items.length === 0 && s.open === 0 && <li className="muted">No gear yet.</li>}
      </ol>
      {atTable && play.usesSpent.some((x) => x > 0) && (
        <button type="button" onClick={() => setRecord((r) => ({ ...r, play: { ...r.play, usesSpent: [] } }))}>
          Restore all uses
        </button>
      )}
      {hasBelt && <Stepper label="Knives in the belt" value={b.knivesInBelt} onChange={(v) => setBuildNum('knivesInBelt', v)} />}
      {hasBag && <Stepper label="Scrolls in the bag" value={b.scrollsInBag} onChange={(v) => setBuildNum('scrollsInBag', v)} />}
      {atTable ? (
        <details>
          <summary>Add gear</summary>
          {picker}
        </details>
      ) : (
        picker
      )}
    </div>
  )
}
