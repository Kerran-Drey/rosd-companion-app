import { useState } from 'react'
import { HOMEBREW_EDIT_PACK_ID, editableEntries, emptyHomebrewPack, featureEntry, newEntryId, removeEntry, toggleFeature, upsertEntry, type EditableEntry } from '../../content/homebrew-edit.ts'
import type { Library, TableIndex } from '../../content/library.ts'
import { carryOver } from '../../party/content.ts'
import { packToJson } from '../../content/pack-file.ts'
import type {
  Ability,
  ClassFeature,
  Companion,
  ContentPack,
  Enemy,
  Injury,
  Item,
  ItemKind,
  Limitation,
  RangerClass,
  TableName,
  Trait,
} from '../../content/schema.ts'
import { SKILL_KEYS, SKILL_LABELS } from '../../engine/types.ts'
import { ConfirmButton, Picker } from '../components.tsx'
import { byName } from '../rangers/shared.ts'
import type { LibraryState } from '../useLibrary.ts'
import { download } from '../util.ts'
import { Check, Choice, NumField, StatFields, TextField } from './fields.tsx'

const TABLE_LABELS: [TableName, string][] = [
  ['items', 'Items'],
  ['abilities', 'Abilities and spells'],
  ['traits', 'Traits'],
  ['limitations', 'Limitations'],
  ['injuries', 'Injuries'],
  ['companions', 'Companions'],
  ['enemies', 'Enemies'],
  ['classes', 'Classes'],
]

const ITEM_KINDS: [ItemKind, string][] = [
  ['basic', 'Basic gear'],
  ['magicalEquipment', 'Magical equipment'],
  ['magicItem', 'Magic item'],
  ['magicWeapon', 'Magic weapon'],
  ['potion', 'Potion'],
  ['herb', 'Herb'],
  ['scroll', 'Scroll'],
  ['rare', 'Rare'],
]

const source = { pack: HOMEBREW_EDIT_PACK_ID }
const blankStats = { move: 6, fight: 0, shoot: 0, armour: 10, will: 0, health: 10 }

function blank(table: TableName): ContentPack[TableName][number] {
  const base = { id: newEntryId(table), name: '', nameHash: '', hooks: [], source, description: '' }
  switch (table) {
    case 'items':
      return { ...base, baseHash: '', kind: 'basic', utility: false, slotModifier: 0 } satisfies Item
    case 'abilities':
      return { ...base, isSpell: false, classOnly: false, rare: false } satisfies Ability
    case 'traits':
      return { ...base, buildPoints: 0.5, slotModifier: 0 } satisfies Trait
    case 'limitations':
      return { ...base, severity: 'minor', refund: 0.5 } satisfies Limitation
    case 'injuries':
      return { ...base } satisfies Injury
    case 'companions':
      return { ...base, stats: { ...blankStats }, recruitmentCost: 0 } satisfies Companion
    case 'enemies':
      return { ...base, stats: { ...blankStats }, xp: 0 } satisfies Enemy
    case 'classes':
      return { ...base, buildPoints: 10, stats: { ...blankStats, fight: 2, shoot: 1, will: 4, health: 18 }, skills: {}, traits: [], limitations: [], innate: [] } satisfies RangerClass
  }
}

/** What the "New …" button makes, per table. */
const SINGULAR: Record<TableName, string> = {
  items: 'item',
  abilities: 'ability or spell',
  traits: 'trait',
  limitations: 'limitation',
  injuries: 'injury',
  companions: 'companion',
  enemies: 'enemy',
  classes: 'class',
}

/** Forms for the player's own homebrew and for imported entries. Both are saved in one pack on the device. */
export function HomebrewEditor({ state }: { state: LibraryState }) {
  const stored = state.stored.find((s) => s.id === HOMEBREW_EDIT_PACK_ID)?.pack
  const pack = stored ?? emptyHomebrewPack()
  const [table, setTable] = useState<TableName>('items')
  const [draft, setDraft] = useState<ContentPack[TableName][number]>()
  /** The entry as it was when the form opened. */
  const [opened, setOpened] = useState<ContentPack[TableName][number]>()
  const [error, setError] = useState<string>()
  const [query, setQuery] = useState('')
  const all = editableEntries(state.library, [...state.builtin, ...state.stored.map((s) => s.pack)], table).sort((a, b) => byName(a.entry, b.entry))
  const q = query.trim().toLowerCase()
  const shown = q ? all.filter(({ entry }) => entry.name.toLowerCase().includes(q)) : all
  const own = shown.filter((e) => !e.from)
  const imported = shown.filter((e) => e.from)
  const total = TABLE_LABELS.reduce((n, [t]) => n + pack[t].length, 0)

  function edit({ id }: { id: string }) {
    const entry = structuredClone(state.library.tables[table].byId.get(id)!) as ContentPack[TableName][number]
    // Packs can leave it to the app whether a trait is class-only. Spell it out, so that the form shows it.
    if (table === 'traits') (entry as Trait).classOnly ??= state.library.classOnlyTraits.has(id)
    setOpened(entry)
    setDraft(entry)
  }

  const row = ({ entry, from, changed }: EditableEntry) => (
    <li key={entry.id}>
      <div>
        <strong>{entry.name}</strong> {changed && <span className="tag">changed</span>}
        {from && <div className="muted">{from.name}</div>}
      </div>
      <span className="actions">
        <button type="button" aria-label={`Edit ${entry.name}`} onClick={() => edit(entry)}>
          Edit
        </button>
        {(changed || !from) && (
          <ConfirmButton onConfirm={() => void state.save(removeEntry(pack, table, entry.id))}>{changed ? 'Undo changes' : 'Delete'}</ConfirmButton>
        )}
      </span>
    </li>
  )

  async function save() {
    if (!draft) return
    if (!draft.name.trim()) return setError('Give it a name.')
    try {
      // Someone else in a linked party may have changed it since.
      const now = opened?.id === draft.id && state.library.tables[table].byId.get(draft.id)
      const next = await upsertEntry(pack, table, { ...(now ? carryOver<object>(now, opened, draft) : draft), name: draft.name.trim() } as never)
      await state.save(next)
      setDraft(undefined)
      setError(undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div>
      <h2>Homebrew</h2>
      <p className="lede">
        Make your own items, abilities, traits, companions, enemies and classes, or change the ones you imported. The
        import itself stays as it is, so you can undo a change, and importing the file again keeps your changes.{' '}
        {state.linked
          ? 'In your linked party, everything here goes to every player, and all of them can edit it.'
          : 'Your own entries and your changes are saved as one pack. Export it to share with your group; they import it in the Content tab.'}
      </p>
      <nav className="steps" aria-label="Homebrew tables">
        {TABLE_LABELS.map(([t, label]) => (
          <button
            key={t}
            type="button"
            aria-pressed={t === table}
            onClick={() => {
              setTable(t)
              setDraft(undefined)
              setError(undefined)
              setQuery('')
            }}
          >
            {label}
            {state.library.tables[t].all.length ? <span className="muted"> {state.library.tables[t].all.length}</span> : null}
          </button>
        ))}
      </nav>

      {draft ? (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <EntryForm table={table} draft={draft} onChange={setDraft} lib={state.library} />
          {error && <p className="over">{error}</p>}
          <div className="actions">
            <button type="submit" className="primary">
              Save
            </button>
            <button type="button" onClick={() => (setDraft(undefined), setError(undefined))}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="stack">
            <div className="actions wrap">
              <button type="button" className="primary" onClick={() => setDraft(blank(table))}>
                New {SINGULAR[table]}
              </button>
              {total > 0 && (
                <button type="button" onClick={() => download('my-homebrew.pack.json', packToJson(pack))}>
                  Export homebrew
                </button>
              )}
            </div>
            {all.length > 8 && (
              <input type="search" aria-label="Search by name" placeholder="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
          </div>
          <h3>{state.linked ? "The party's own" : 'Your own'}</h3>
          <ul className="packs">
            {own.map(row)}
            {own.length === 0 && <li className="muted">{q ? 'No matches.' : 'Nothing here yet.'}</li>}
          </ul>
          {all.some((e) => e.from) && (
            <>
              <h3>Imported</h3>
              <ul className="packs">
                {imported.map(row)}
                {imported.length === 0 && <li className="muted">No matches.</li>}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}

/** "Works like" copies the rule hooks of an existing entry, such as an armour's effect. */
function WorksLike<T extends { id: string; name: string; hooks: string[] }>({ entries, hooks, onChange }: { entries: T[]; hooks: string[]; onChange: (hooks: string[]) => void }) {
  const withHooks = entries.filter((e) => e.hooks.length > 0).sort(byName)
  if (withHooks.length === 0) return null
  const current = withHooks.find((e) => e.hooks.join() === hooks.join())?.id ?? ''
  return (
    <label>
      Works like (for the app's rules)
      <select value={current} onChange={(e) => onChange(withHooks.find((x) => x.id === e.target.value)?.hooks ?? [])}>
        <option value="">Nothing special</option>
        {withHooks.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function EntryForm({ table, draft, onChange, lib }: { table: TableName; draft: ContentPack[TableName][number]; onChange: (d: never) => void; lib: Library }) {
  const set = (patch: object) => onChange({ ...draft, ...patch } as never)
  const common = (
    <>
      <TextField label="Name" required value={draft.name} onChange={(name) => set({ name })} />
      <TextField label="Description" multiline value={draft.description} onChange={(description) => set({ description })} />
    </>
  )
  switch (table) {
    case 'items': {
      const d = draft as Item
      return (
        <div className="stack">
          {common}
          <Choice label="Kind" value={d.kind} options={ITEM_KINDS} onChange={(kind) => set({ kind })} />
          <NumField label="Item slots it takes" value={1 - d.slotModifier} onChange={(v) => set({ slotModifier: 1 - (v ?? 1) })} />
          <NumField label="Uses" hint="(leave empty if unlimited)" value={d.maxUses} onChange={(v) => set({ maxUses: v && v > 0 ? Math.round(v) : undefined })} />
          <Check label="Utility item" checked={d.utility} onChange={(utility) => set({ utility })} />
          <WorksLike entries={lib.tables.items.all} hooks={d.hooks} onChange={(hooks) => set({ hooks })} />
        </div>
      )
    }
    case 'abilities': {
      const d = draft as Ability
      return (
        <div className="stack">
          {common}
          <Check label="Spell" checked={d.isSpell} onChange={(isSpell) => set({ isSpell })} />
          <Check label="Class only" checked={d.classOnly} onChange={(classOnly) => set({ classOnly })} />
          <Check label="Rare" checked={d.rare} onChange={(rare) => set({ rare })} />
        </div>
      )
    }
    case 'traits': {
      const d = draft as Trait
      return (
        <div className="stack">
          {common}
          <NumField label="Build point cost" step={0.5} value={d.buildPoints} onChange={(v) => set({ buildPoints: Math.max(0, v ?? 0) })} />
          <NumField label="Item slot modifier" value={d.slotModifier} onChange={(v) => set({ slotModifier: v ?? 0 })} />
          <Check label="Only for a class that has it" checked={d.classOnly} onChange={(classOnly) => set({ classOnly })} />
          <WorksLike entries={lib.tables.traits.all} hooks={d.hooks} onChange={(hooks) => set({ hooks })} />
        </div>
      )
    }
    case 'limitations': {
      const d = draft as Limitation
      return (
        <div className="stack">
          {common}
          <Choice
            label="Severity"
            value={d.severity}
            options={[
              ['minor', 'Minor'],
              ['major', 'Major'],
              ['class', 'Class limitation'],
            ]}
            onChange={(severity) => set({ severity })}
          />
          <NumField label="Build points refunded" step={0.5} value={d.refund} onChange={(v) => set({ refund: Math.max(0, v ?? 0) })} />
        </div>
      )
    }
    case 'injuries': {
      const d = draft as Injury
      return (
        <div className="stack">
          {common}
          <WorksLike entries={lib.tables.injuries.all} hooks={d.hooks} onChange={(hooks) => set({ hooks })} />
        </div>
      )
    }
    case 'companions': {
      const d = draft as Companion
      return (
        <div className="stack">
          {common}
          <StatFields nullable stats={d.stats} onChange={(stats) => set({ stats })} />
          <TextField label="Traits and skills" value={d.traitsAndSkills} onChange={(traitsAndSkills) => set({ traitsAndSkills })} />
          <TextField label="Gear" value={d.gear} onChange={(gear) => set({ gear })} />
          <TextField label="Spells" value={d.spells} onChange={(spells) => set({ spells })} />
          <NumField label="Recruitment cost (RP)" value={d.recruitmentCost} onChange={(v) => set({ recruitmentCost: v ?? null })} />
        </div>
      )
    }
    case 'enemies': {
      const d = draft as Enemy
      return (
        <div className="stack">
          <TextField label="Name" required value={d.name} onChange={(name) => set({ name })} />
          <StatFields nullable stats={d.stats} onChange={(stats) => set({ stats })} />
          <TextField label="Notes" value={d.notes} onChange={(notes) => set({ notes })} />
          <NumField label="XP for defeating one" value={d.xp} onChange={(v) => set({ xp: v ?? null })} />
        </div>
      )
    }
    case 'classes':
      return <ClassForm draft={draft as RangerClass} set={set} lib={lib} />
  }
}

function ClassForm({ draft: d, set, lib }: { draft: RangerClass; set: (patch: Partial<RangerClass>) => void; lib: Library }) {
  const { traits, limitations, abilities } = lib.tables
  const ids = <T extends { id: string; nameHash: string }>(fs: ClassFeature[], index: TableIndex<T>) => fs.flatMap((f) => featureEntry(f, index)?.id ?? [])
  const entries = <T extends { id: string; name: string; description?: string }>(all: T[]) =>
    [...all].sort(byName).map((e) => ({ id: e.id, name: e.name, description: e.description }))
  return (
    <div className="stack">
      <TextField label="Name" required value={d.name} onChange={(name) => set({ name })} />
      <TextField label="Abbreviation" value={d.abbreviation} onChange={(abbreviation) => set({ abbreviation })} />
      <TextField label="Description" multiline value={d.description} onChange={(description) => set({ description })} />
      <NumField label="Build points" step={0.5} value={d.buildPoints} onChange={(v) => set({ buildPoints: v ?? 0 })} />
      <h4>Starting stats</h4>
      <StatFields stats={d.stats} onChange={(s) => set({ stats: { move: s.move ?? 0, fight: s.fight ?? 0, shoot: s.shoot ?? 0, armour: s.armour ?? 0, will: s.will ?? 0, health: s.health ?? 0 } })} />
      <details>
        <summary>Skill modifiers</summary>
        <div className="stat-fields">
          {SKILL_KEYS.map((k) => (
            <NumField key={k} label={SKILL_LABELS[k]} value={d.skills[k] ?? 0} onChange={(v) => set({ skills: { ...d.skills, [k]: v || undefined } })} />
          ))}
        </div>
      </details>
      <details>
        <summary>Class traits ({d.traits.length})</summary>
        <p className="muted">Make new ones under Traits first; tick "Only for a class that has it" to keep them for this class.</p>
        <Picker entries={entries(lib.tables.traits.all)} selected={ids(d.traits, traits)} onToggle={(id) => set({ traits: toggleFeature(d.traits, id, traits) })} placeholder="Search traits" />
      </details>
      <details>
        <summary>Class limitations ({d.limitations.length})</summary>
        <Picker
          entries={entries(lib.tables.limitations.all)}
          selected={ids(d.limitations, limitations)}
          onToggle={(id) => set({ limitations: toggleFeature(d.limitations, id, limitations) })}
          placeholder="Search limitations"
        />
      </details>
      <details>
        <summary>Innate abilities and spells ({d.innate.length})</summary>
        <Picker entries={entries(lib.tables.abilities.all)} selected={ids(d.innate, abilities)} onToggle={(id) => set({ innate: toggleFeature(d.innate, id, abilities) })} placeholder="Search abilities and spells" />
      </details>
    </div>
  )
}
