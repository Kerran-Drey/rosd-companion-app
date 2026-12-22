import { useState, type ReactNode } from 'react'
import type { Library } from '../../content/library.ts'
import type { CompanionAbility, CompanionGear, CompanionTrait } from '../../engine/companion.ts'
import { Entry, Picker, type PickerEntry } from '../components.tsx'
import { abilityTags, byName, itemTags, toEntry, traitTags } from './shared.ts'
import { UsedBox } from './SheetView.tsx'

/** A titled section with an "Add" area that opens a library picker and, optionally, free text. */
function AddArea({
  label,
  entries,
  selected,
  onPick,
  onText,
}: {
  label: string
  entries: PickerEntry[]
  selected: string[]
  onPick: (id: string) => void
  onText?: (text: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
    )
  return (
    <div className="stack add-area">
      <Picker entries={entries} selected={selected} addOnly placeholder="Search" onToggle={onPick} />
      {onText && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim()) onText(text.trim())
            setText('')
          }}
        >
          <input aria-label="Not in the library" placeholder="Not in the library" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">Add</button>
        </form>
      )}
      <button type="button" onClick={() => setOpen(false)}>
        Done
      </button>
    </div>
  )
}

function RemoveButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="danger" aria-label={`Remove ${name}`} onClick={onClick}>
      ×
    </button>
  )
}

function Section({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={wide ? 'cs-sec cs-wide companion-section' : 'cs-sec companion-section'}>
      <h4 className="cs-band">{title}</h4>
      {children}
    </section>
  )
}

/** Traits from the companion's listing, matched to the library; editable. */
export function CompanionTraits({
  traits,
  list,
  lib,
  onChange,
}: {
  traits: CompanionTrait[]
  list: CompanionGear[]
  lib: Library
  onChange: (traits: CompanionGear[]) => void
}) {
  const entries = [...lib.tables.traits.all].sort(byName).map((t) => toEntry(t, traitTags))
  return (
    <Section title="Traits">
      <ul className="entries cs-rows">
        {traits.map((t, k) => (
          <Entry key={`${t.name}-${k}`} name={t.trait?.name ?? t.name} description={t.trait?.description}>
            <RemoveButton name={t.trait?.name ?? t.name} onClick={() => onChange(list.filter((_, j) => j !== k))} />
          </Entry>
        ))}
        {traits.length === 0 && <li className="muted">None.</li>}
      </ul>
      <div className="cs-pad">
        <AddArea
          label="Add trait"
          entries={entries}
          selected={list.flatMap((t) => (t.itemId ? [t.itemId] : []))}
          onPick={(id) => {
            const t = lib.tables.traits.byId.get(id)
            if (t && !list.some((x) => x.itemId === id)) onChange([...list, { name: t.name, itemId: id }])
          }}
          onText={(name) => onChange([...list, { name }])}
        />
      </div>
    </Section>
  )
}

/** Heroic abilities and spells with tick boxes for the current scenario. */
export function CompanionAbilities({
  abilities,
  notes,
  used,
  lib,
  onUsed,
  onAdd,
  onRemoveAdded,
  wide,
}: {
  abilities: CompanionAbility[]
  notes: string[]
  used: string[]
  lib: Library
  onUsed: (used: string[]) => void
  onAdd: (id: string) => void
  onRemoveAdded: (index: number) => void
  /** Take the traits section's place when there is none. */
  wide?: boolean
}) {
  const usedSet = new Set(used)
  const entries = [...lib.tables.abilities.all].sort(byName).map((a) => toEntry(a, abilityTags))
  const addedIndex = new Map(abilities.filter((a) => a.from === 'added').map((a, i) => [a.key, i]))
  return (
    <Section title="Heroic abilities and spells" wide={wide}>
      {notes.length > 0 && <p className="muted cs-pad">{notes.join(', ')}</p>}
      <ul className="entries cs-rows">
        {abilities.map((a) => {
          const index = addedIndex.get(a.key) ?? -1
          return (
            <Entry
              key={a.key}
              name={a.name}
              description={a.ability?.description}
              tags={[...(a.ability ? abilityTags(a.ability).slice(0, 1) : []), ...(a.from === 'progression' ? ['progression'] : [])]}
              lead={
                <UsedBox
                  used={usedSet.has(a.key)}
                  name={a.name}
                  onChange={(v) => onUsed(v ? [...used.filter((k) => k !== a.key), a.key] : used.filter((k) => k !== a.key))}
                />
              }
            >
              {a.from === 'added' && <RemoveButton name={a.name} onClick={() => onRemoveAdded(index)} />}
            </Entry>
          )
        })}
        {abilities.length === 0 && <li className="muted">None.</li>}
      </ul>
      <div className="actions wrap cs-pad">
        <AddArea label="Add ability or spell" entries={entries} selected={[]} onPick={onAdd} />
        {used.length > 0 && (
          <button type="button" onClick={() => onUsed([])}>
            Ready all for a new scenario
          </button>
        )}
      </div>
    </Section>
  )
}

/** Gear: starts from the listing; items can be removed and added, with use counters for limited items. */
export function CompanionGearList({
  gear,
  usesSpent,
  lib,
  onChange,
}: {
  gear: CompanionGear[]
  usesSpent: number[]
  lib: Library
  onChange: (gear: CompanionGear[], usesSpent: number[]) => void
}) {
  const entries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))
  const uses = () => gear.map((_, n) => usesSpent[n] ?? 0)
  const add = (g: CompanionGear) => onChange([...gear, g], [...uses(), 0])
  return (
    <Section title="Gear">
      <ul className="entries cs-rows">
        {gear.map((g, k) => {
          const item = g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined
          const name = item?.name ?? g.name
          const max = item?.maxUses
          const left = max ? max - (usesSpent[k] ?? 0) : 0
          const setSpent = (v: number) => {
            const u = uses()
            u[k] = v
            onChange(gear, u)
          }
          return (
            <Entry key={`${g.name}-${k}`} name={name} description={item?.description}>
              {max ? (
                <span className="uses" aria-label={`${left} of ${max} uses left`}>
                  {Array.from({ length: max }, (_, u) => (
                    <button
                      key={u}
                      type="button"
                      className={u < left ? 'pip' : 'pip spent'}
                      aria-label={u < left ? `Spend use ${u + 1} of ${name}` : `Restore use ${u + 1} of ${name}`}
                      onClick={() => setSpent(u < left ? max - u : max - u - 1)}
                    />
                  ))}
                </span>
              ) : null}
              <RemoveButton
                name={name}
                onClick={() =>
                  onChange(
                    gear.filter((_, j) => j !== k),
                    uses().filter((_, j) => j !== k),
                  )
                }
              />
            </Entry>
          )
        })}
        {gear.length === 0 && <li className="muted">None.</li>}
      </ul>
      <div className="actions wrap cs-pad">
        <AddArea
          label="Add gear"
          entries={entries}
          selected={[]}
          onPick={(id) => {
            const item = lib.tables.items.byId.get(id)
            if (item) add({ name: item.name, itemId: id })
          }}
          onText={(name) => add({ name })}
        />
        {usesSpent.some((x) => x > 0) && (
          <button type="button" onClick={() => onChange(gear, [])}>
            Restore all uses
          </button>
        )}
      </div>
      <p className="muted cs-pad">
        The companion's stat line already counts its starting gear. If a swap changes a stat, use Other stat adjustments.
      </p>
    </Section>
  )
}
