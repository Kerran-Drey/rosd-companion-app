import { useState, type ReactNode } from 'react'
import { hasHook, type Library } from '../../content/library.ts'
import type { Item } from '../../content/schema.ts'
import type { CompanionGear } from '../../engine/companion.ts'
import type { ItemSlots, SlotResult } from '../../engine/slots.ts'
import { Picker, Stepper } from '../components.tsx'
import { byName, itemTags, toEntry, type EditorProps } from './shared.ts'

/**
 * The ranger's item slots: reorder, remove and add items, with uses left on
 * the sheet.
 */
export function GearEditor({ record, sheet, lib, setRecord, atTable }: EditorProps & { atTable: boolean }) {
  const b = record.build
  const setBuildNum = (key: 'knivesInBelt' | 'scrollsInBag', v: number) => setRecord((r) => ({ ...r, build: { ...r.build, [key]: v } }))
  const hasBelt = sheet.items.some((i) => hasHook(i, 'throwingKnifeBelt'))
  const hasBag = sheet.items.some((i) => hasHook(i, 'scrollBag'))
  return (
    <SlotList
      gear={b.items.map((itemId) => ({ name: 'Unknown item', itemId }))}
      slots={sheet.slots}
      usesSpent={record.play.usesSpent}
      lib={lib}
      atTable={atTable}
      onChange={(gear, usesSpent) =>
        setRecord((r) => ({ ...r, build: { ...r.build, items: gear.flatMap((g) => g.itemId ?? []) }, play: { ...r.play, usesSpent } }))
      }
    >
      {hasBelt && <Stepper label="Knives in the belt" value={b.knivesInBelt} onChange={(v) => setBuildNum('knivesInBelt', v)} />}
      {hasBag && <Stepper label="Scrolls in the bag" value={b.scrollsInBag} onChange={(v) => setBuildNum('scrollsInBag', v)} />}
    </SlotList>
  )
}

/** Gear by item slot, for a ranger or a companion. Spent uses follow their item when it moves or another is removed. */
export function SlotList({
  gear,
  slots: s,
  usesSpent,
  lib,
  atTable,
  freeText,
  onChange,
  children,
}: {
  gear: CompanionGear[]
  slots: SlotResult
  usesSpent: number[]
  lib: Library
  /** On the sheet: show the uses left, and keep the item search folded away. */
  atTable: boolean
  /** Allow gear that is not in the library. */
  freeText?: boolean
  onChange: (gear: CompanionGear[], usesSpent: number[]) => void
  children?: ReactNode
}) {
  const entries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))
  const uses = gear.map((_, n) => usesSpent[n] ?? 0)

  const move = (n: number, d: number) => {
    const m = n + d
    const g = [...gear]
    const u = [...uses]
    ;[g[n], g[m]] = [g[m], g[n]]
    ;[u[n], u[m]] = [u[m], u[n]]
    onChange(g, u)
  }
  const remove = (n: number) =>
    onChange(
      gear.filter((_, k) => k !== n),
      uses.filter((_, k) => k !== n),
    )
  const insert = (g: CompanionGear, at = gear.length) => onChange(gear.toSpliced(at, 0, g), uses.toSpliced(at, 0, 0))
  const fromLibrary = (id: string): CompanionGear => ({ name: lib.tables.items.byId.get(id)?.name ?? 'Unknown item', itemId: id })
  const picker = (
    <Picker
      entries={entries}
      selected={gear.flatMap((g) => g.itemId ?? [])}
      addOnly
      onToggle={(id) => insert(fromLibrary(id))}
      placeholder="Search items to add"
    />
  )

  return (
    <div className="stack">
      <p className={s.taken > s.total ? 'over' : 'muted'}>
        {s.taken} of {s.total} item slots used.
      </p>
      <ol className="slots">
        {gear.map((g, n) => {
          const item = g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined
          const max = atTable ? item?.maxUses : undefined
          return (
            <li key={`${g.itemId ?? g.name}-${n}`} data-slot={s.items[n].label} className={s.items[n].over ? 'over' : undefined}>
              <details>
                <summary>
                  {item?.name ?? g.name}
                  {item &&
                    itemTags(item, taggedSlots(item, s.items[n])).map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                </summary>
                {item?.description && <p className="muted">{item.description}</p>}
              </details>
              {hasHook(item, 'herbPouch') && <PouchPicker pouch={s.pouch} lib={lib} onPick={(id) => insert(fromLibrary(id), n + 1)} />}
              {max ? (
                <Uses
                  name={item?.name ?? g.name}
                  max={max}
                  spent={uses[n]}
                  onChange={(v) => onChange(gear, uses.with(n, v))}
                />
              ) : null}
              <span className="actions">
                <button type="button" aria-label="Move up" disabled={n === 0} onClick={() => move(n, -1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" disabled={n === gear.length - 1} onClick={() => move(n, 1)}>
                  ↓
                </button>
                <button type="button" className="danger" aria-label="Remove" onClick={() => remove(n)}>
                  ×
                </button>
              </span>
            </li>
          )
        })}
        {s.empty.map((label) => (
          <li key={label} data-slot={label} className="slot-empty">
            <span className="muted">Empty</span>
          </li>
        ))}
        {gear.length + s.empty.length === 0 && <li className="muted">No gear.</li>}
      </ol>
      {atTable && uses.some((x) => x > 0) && (
        <button type="button" onClick={() => onChange(gear, [])}>
          Restore all uses
        </button>
      )}
      {children}
      {atTable ? (
        <details>
          <summary>Add gear</summary>
          {picker}
          {freeText && <FreeText onAdd={(name) => insert({ name })} />}
        </details>
      ) : (
        picker
      )}
    </div>
  )
}

/** The slots to show on an item's tag: what it takes here, unless its label already says where it is. */
function taggedSlots(item: Item, { slots, label }: ItemSlots): number {
  if (item.slotModifier > 1) return 1 - item.slotModifier
  return slots > 0 || label === 'No slot' ? slots : 1
}

/** Choose the herbs a herb pouch holds. */
function PouchPicker({ pouch, lib, onPick }: { pouch: SlotResult['pouch']; lib: Library; onPick: (id: string) => void }) {
  const count = `${pouch.held} of ${pouch.room} herbs`
  if (pouch.held >= pouch.room) return <span className="muted">{count}</span>
  const herbs = lib.tables.items.all.filter((i) => i.kind === 'herb').sort(byName)
  return (
    <select className="pouch-picker" aria-label="Put a herb in the pouch" value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
      <option value="">{count}: add…</option>
      {herbs.map((h) => (
        <option key={h.id} value={h.id}>
          {h.name}
        </option>
      ))}
    </select>
  )
}

function Uses({ name, max, spent, onChange }: { name: string; max: number; spent: number; onChange: (spent: number) => void }) {
  const left = max - spent
  return (
    <span className="uses" aria-label={`${left} of ${max} uses left`}>
      {Array.from({ length: max }, (_, u) => (
        <button
          key={u}
          type="button"
          className={u < left ? 'pip' : 'pip spent'}
          aria-label={u < left ? `Spend use ${u + 1} of ${name}` : `Restore use ${u + 1} of ${name}`}
          onClick={() => onChange(u < left ? max - u : max - u - 1)}
        />
      ))}
    </span>
  )
}

/** Add something by name that the library doesn't have. */
export function FreeText({ onAdd }: { onAdd: (name: string) => void }) {
  const [text, setText] = useState('')
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onAdd(text.trim())
        setText('')
      }}
    >
      <input aria-label="Not in the library" placeholder="Not in the library" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Add</button>
    </form>
  )
}
