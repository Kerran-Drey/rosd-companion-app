import { useState } from 'react'
import type { HookId } from '../../content/hooks.ts'
import { hasHook, type Library } from '../../content/library.ts'
import type { Ability, Item } from '../../content/schema.ts'
import type { CompanionGear } from '../../engine/companion.ts'
import type { ItemSlots, SlotResult } from '../../engine/slots.ts'
import type { SpellRings, Spellbook, SpellbookChoices } from '../../engine/spellbook.ts'
import { Picker } from '../components.tsx'
import { byName, itemTags, toEntry, type EditorProps } from './shared.ts'

/**
 * The ranger's item slots: reorder, remove and add items, with uses left on
 * the sheet.
 */
export function GearEditor({ record, sheet, lib, setRecord, atTable }: EditorProps & { atTable: boolean }) {
  const b = record.build
  return (
    <SlotList
      gear={b.items.map((itemId) => ({ name: 'Unknown item', itemId }))}
      slots={sheet.slots}
      usesSpent={record.play.usesSpent}
      lib={lib}
      atTable={atTable}
      onChange={(gear, usesSpent, ringSpellIds) =>
        setRecord((r) => ({ ...r, build: { ...r.build, items: gear.flatMap((g) => g.itemId ?? []), ringSpellIds }, play: { ...r.play, usesSpent } }))
      }
      held={b}
      spellbook={sheet.spellbook}
      rings={sheet.rings}
      onHeld={(patch) => setRecord((r) => ({ ...r, build: { ...r.build, ...patch } }))}
    />
  )
}

/** What the player put in a knife belt, scroll bag, spellbook or spell ring. */
interface Held extends SpellbookChoices {
  knivesInBelt?: number
  scrollsInBag?: number
}

/** Gear by item slot, for a ranger or a companion. Spent uses and ring spells follow their item when it moves or another is removed. */
export function SlotList({
  gear,
  slots: s,
  usesSpent,
  lib,
  atTable,
  freeText,
  held,
  spellbook,
  rings,
  onChange,
  onHeld,
}: {
  gear: CompanionGear[]
  slots: SlotResult
  usesSpent: number[]
  lib: Library
  /** On the sheet: show the uses left, and keep the item search folded away. */
  atTable: boolean
  /** Allow gear that is not in the library. */
  freeText?: boolean
  held: Held
  spellbook?: Spellbook
  rings?: SpellRings
  onChange: (gear: CompanionGear[], usesSpent: number[], ringSpellIds: string[]) => void
  onHeld: (patch: Held) => void
}) {
  const entries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))
  const uses = gear.map((_, n) => usesSpent[n] ?? 0)
  const ringSpells = gear.map((_, n) => held.ringSpellIds?.[n] ?? '')

  const move = (n: number, d: number) => {
    const m = n + d
    const swap = <T,>(list: T[]) => list.with(n, list[m]).with(m, list[n])
    onChange(swap(gear), swap(uses), swap(ringSpells))
  }
  const remove = (n: number) => onChange(gear.toSpliced(n, 1), uses.toSpliced(n, 1), ringSpells.toSpliced(n, 1))
  const insert = (g: CompanionGear, at = gear.length) => 
    onChange(gear.toSpliced(at, 0, g), uses.toSpliced(at, 0, 0), ringSpells.toSpliced(at, 0, ''))
  const fromLibrary = (id: string): CompanionGear => ({ name: lib.tables.items.byId.get(id)?.name ?? 'Unknown item', itemId: id })
  // One belt, bag and book count, however many are carried.
  const isFirst = (n: number, hook: HookId) =>
    gear.findIndex((g) => hasHook(g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined, hook)) === n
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
              {isFirst(n, 'throwingKnifeBelt') && (
                <CountMenu label="Knives in the belt" one="knife" many="knives" value={held.knivesInBelt ?? 0} onChange={(v) => onHeld({ knivesInBelt: v })} />
              )}
              {isFirst(n, 'scrollBag') && (
                <CountMenu label="Scrolls in the bag" one="scroll" many="scrolls" value={held.scrollsInBag ?? 0} onChange={(v) => onHeld({ scrollsInBag: v })} />
              )}
              {spellbook && isFirst(n, 'spellbook') && (
                <>
                  <SpellMenu label="Saved spell" prefix="Saved" options={spellbook.savedOptions} value={spellbook.saved?.id} onChange={(id) => onHeld({ savedSpellId: id })} />
                  {spellbook.openOptions && (
                    <SpellMenu label="Open slot" prefix="Open slot" options={spellbook.openOptions} value={spellbook.open?.id} onChange={(id) => onHeld({ openSpellId: id })} />
                  )}
                </>
              )}
              {rings && hasHook(item, 'spellRing') && (
                <SpellMenu label="Ring Spell" prefix="Ring Spell" options={rings.options} value={rings.spells[n]?.id} onChange={(id) => onHeld({ ringSpellIds: ringSpells.with(n, id ?? '') })} />
              )}
              {max ? (
                <Uses
                  name={item?.name ?? g.name}
                  max={max}
                  spent={uses[n]}
                  onChange={(v) => onChange(gear, uses.with(n, v), ringSpells)}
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
        <button type="button" onClick={() => onChange(gear, [], ringSpells)}>
          Restore all uses
        </button>
      )}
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

/** Most knives or scrolls the menu offers. */
const MENU_COUNT = 12

/** Choose how many knives a belt or scrolls a bag holds. */
function CountMenu({ label, one, many, value, onChange }: { label: string; one: string; many: string; value: number; onChange: (v: number) => void }) {
  return (
    <select className="slot-menu" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: Math.max(MENU_COUNT, value) + 1 }, (_, n) => (
        <option key={n} value={n}>
          {n} {n === 1 ? one : many}
        </option>
      ))}
    </select>
  )
}

/** Choose a spell to keep in a spellbook or ring. The menu shows its label while it is empty. */
function SpellMenu({
  label,
  prefix,
  options,
  value,
  onChange,
}: {
  label: string
  /** Shown before the chosen spell. */
  prefix: string
  options: Ability[]
  value: string | undefined
  onChange: (id: string | undefined) => void
}) {
  return (
    <select className="slot-menu" aria-label={label} value={value ?? ''} disabled={options.length === 0} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{value ? 'None' : label}</option>
      {options.map((a) => (
        <option key={a.id} value={a.id}>
          {a.id === value ? `${prefix}: ${a.name}` : a.name}
        </option>
      ))}
    </select>
  )
}

/** Choose the herbs a herb pouch holds. */
function PouchPicker({ pouch, lib, onPick }: { pouch: SlotResult['pouch']; lib: Library; onPick: (id: string) => void }) {
  const count = `${pouch.held} of ${pouch.room} herbs`
  if (pouch.held >= pouch.room) return <span className="muted">{count}</span>
  const herbs = lib.tables.items.all.filter((i) => i.kind === 'herb').sort(byName)
  return (
    <select className="slot-menu" aria-label="Put a herb in the pouch" value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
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
