import { useState, type ReactNode } from 'react'
import type { Library } from '../../content/library.ts'
import type { CompanionAbility, CompanionGear, CompanionTrait } from '../../engine/companion.ts'
import { Entry, Picker, type PickerEntry } from '../components.tsx'
import { FreeText } from './Gear.tsx'
import { abilityTags, byName, toEntry, traitTags } from './shared.ts'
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
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
    )
  return (
    <div className="stack add-area">
      <Picker entries={entries} selected={selected} addOnly placeholder="Search" onToggle={onPick} />
      {onText && <FreeText onAdd={onText} />}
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
  onChange,
}: {
  traits: CompanionTrait[]
  list: CompanionGear[]
  onChange: (traits: CompanionGear[]) => void
}) {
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
    </Section>
  )
}

/** Give a companion a trait or ability that its listing doesn't have. */
export function AddTrait({ list, lib, onChange }: { list: CompanionGear[]; lib: Library; onChange: (traits: CompanionGear[]) => void }) {
  return (
    <AddArea
      label="Add trait"
      entries={[...lib.tables.traits.all].sort(byName).map((t) => toEntry(t, traitTags))}
      selected={list.flatMap((t) => t.itemId ?? [])}
      onPick={(id) => {
        const t = lib.tables.traits.byId.get(id)
        if (t && !list.some((x) => x.itemId === id)) onChange([...list, { name: t.name, itemId: id }])
      }}
      onText={(name) => onChange([...list, { name }])}
    />
  )
}

export function AddAbility({ lib, onAdd }: { lib: Library; onAdd: (id: string) => void }) {
  const entries = [...lib.tables.abilities.all].sort(byName).map((a) => toEntry(a, abilityTags))
  return <AddArea label="Add ability or spell" entries={entries} selected={[]} onPick={onAdd} />
}

/** Heroic abilities and spells with tick boxes for the current scenario. */
export function CompanionAbilities({
  abilities,
  notes,
  used,
  onUsed,
  onRemoveAdded,
  wide,
}: {
  abilities: CompanionAbility[]
  notes: string[]
  used: string[]
  onUsed: (used: string[]) => void
  onRemoveAdded: (index: number) => void
  /** Take the traits section's place when there is none. */
  wide?: boolean
}) {
  const usedSet = new Set(used)
  const addedIndex = new Map(abilities.filter((a) => a.from === 'added').map((a, i) => [a.key, i]))
  return (
    <Section title="Heroic Abilities and Spells" wide={wide}>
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
      {used.length > 0 && (
        <button type="button" className="cs-foot" onClick={() => onUsed([])}>
          Ready all for a new scenario
        </button>
      )}
    </Section>
  )
}
