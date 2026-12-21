import { POISON_NOTE, formatWithDamage } from '../../engine/ranger.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS, type StatKey } from '../../engine/types.ts'
import { Entry, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { Portrait } from '../Portrait.tsx'
import { GearEditor } from './Gear.tsx'
import { abilityTags, byName, toEntry, type EditorProps } from './shared.ts'

/** The ranger at the table: stats, health, conditions, skills, gear and notes. */
export function SheetView({ record, sheet, lib, rules, setRecord, setBuild }: EditorProps) {
  const { stats, baseStats, damage } = sheet
  const play = record.play
  const health = stats.health - play.wounds
  const cond = record.build.conditions
  const setPlay = (patch: Partial<typeof play>) => setRecord((r) => ({ ...r, play: { ...r.play, ...patch } }))
  const used = new Set(play.usedAbilities)
  const setUsed = (key: string, v: boolean) =>
    setPlay({ usedAbilities: v ? [...play.usedAbilities.filter((k) => k !== key), key] : play.usedAbilities.filter((k) => k !== key) })
  const abilityRows = [
    ...sheet.classAbilities.map((a) => ({ key: `class:${a.name}`, name: a.name, description: a.description, tags: ['class'] })),
    ...sheet.abilities.map((a, n) => ({ key: `${a.id}#${n}`, name: a.name, description: a.description, tags: abilityTags(a) })),
  ]

  const statCell = (k: StatKey) => {
    const v = k === 'fight' ? formatWithDamage(stats.fight, damage.fight) : k === 'shoot' ? formatWithDamage(stats.shoot, damage.shoot) : fmt(stats[k])
    const changed = stats[k] !== baseStats[k]
    return (
      <div key={k} className={changed ? 'stat changed' : 'stat'}>
        <span className="stat-label">{STAT_LABELS[k]}</span>
        <span className="stat-value">{v}</span>
        {changed && <span className="muted stat-base">base {fmt(baseStats[k])}</span>}
      </div>
    )
  }

  const xp = sheet.xp
  const pct = xp.toNextLevel === undefined ? 100 : Math.round((xp.overflow / (xp.overflow + xp.toNextLevel)) * 100)

  return (
    <div className="sheet">
      <div className="sheet-head">
        <Portrait src={record.portrait} name={record.build.name} onChange={(portrait) => setRecord((r) => ({ ...r, portrait }))} />
        <div>
          <span className="big">{sheet.level}</span> level
        </div>
        <div className="xp">
          <div className="muted">
            {xp.xp} XP{xp.toNextLevel !== undefined ? ` · ${xp.toNextLevel} to next level` : ''}
          </div>
          <div className="bar" aria-hidden>
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {cond.poisoned && (
        <p className="note" role="note">
          {POISON_NOTE}
        </p>
      )}
      <div className="stats">{STAT_KEYS.map(statCell)}</div>

      <div className="card health">
        <Stepper
          label={<strong>Health now</strong>}
          value={health}
          min={-99}
          max={stats.health}
          onChange={(v) => setPlay({ wounds: Math.max(0, stats.health - v) })}
          hint={`of ${fmt(stats.health)}`}
        />
        {play.wounds > 0 && (
          <button type="button" onClick={() => setPlay({ wounds: 0 })}>
            Heal fully
          </button>
        )}
      </div>

      <h3>Conditions</h3>
      <div className="stack">
        <Toggle
          label="Poisoned"
          checked={cond.poisoned}
          onChange={(v) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, poisoned: v } }))}
        />
        <Toggle
          label="Diseased"
          checked={cond.diseased}
          onChange={(v) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, diseased: v } }))}
        />
        <Toggle
          label="Badly wounded"
          checked={cond.badlyWounded}
          onChange={(v) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, badlyWounded: v } }))}
        />
        <Stepper label="Hunger" value={cond.hunger} onChange={(v) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, hunger: v } }))} />
      </div>

      <h3>Skills</h3>
      <ul className="skills">
        {SKILL_KEYS.map((k) => (
          <li key={k} className={sheet.skills[k] > 0 ? 'pos' : sheet.skills[k] < 0 ? 'neg' : undefined}>
            <span>{SKILL_LABELS[k]}</span>
            <strong>
              {sheet.skills[k] > 0 ? '+' : ''}
              {sheet.skills[k]}
            </strong>
          </li>
        ))}
      </ul>

      <h3>Heroic abilities and spells</h3>
      <p className="muted">Tick each one as you use it in the scenario.</p>
      <ul className="entries">
        {abilityRows.map(({ key, name, description, tags }) => (
          <Entry key={key} name={name} description={description} tags={tags} lead={<UsedBox used={used.has(key)} name={name} onChange={(v) => setUsed(key, v)} />} />
        ))}
        {abilityRows.length === 0 && <li className="muted">None yet.</li>}
      </ul>
      {used.size > 0 && (
        <button type="button" onClick={() => setPlay({ usedAbilities: [] })}>
          Ready all for a new scenario
        </button>
      )}

      <h3>Traits and limitations</h3>
      <ul className="entries">
        {sheet.traits.map((t) => (
          <Entry key={t.id} name={t.name} description={t.description} tags={['trait']} />
        ))}
        {sheet.limitations.map((l) => (
          <Entry key={l.id} name={l.name} description={l.description} tags={[l.severity === 'class' ? 'class limitation' : 'limitation']} />
        ))}
        {sheet.boughtOffLimitations.map((l) => (
          <Entry key={`off-${l.id}`} name={l.name} description={l.description} tags={['bought off']} />
        ))}
      </ul>

      <h3>Gear</h3>
      <GearEditor {...{ record, sheet, lib, rules, setRecord, setBuild }} atTable />

      <Injuries {...{ record, lib, setBuild }} />

      <h3>Recruitment</h3>
      <p>
        <strong>{fmt(sheet.recruitment.totalRecruitmentPoints)}</strong> recruitment points, up to{' '}
        <strong>{sheet.recruitment.maxCompanions}</strong> companions for {record.players} player{record.players === 1 ? '' : 's'}.
      </p>

      <h3>Notes</h3>
      <textarea rows={4} value={play.notes} onChange={(e) => setPlay({ notes: e.target.value })} aria-label="Notes" />

      <Warnings warnings={sheet.warnings.filter((w) => w.code !== 'condition.poisoned')} />
    </div>
  )
}

function Injuries({ record, lib, setBuild }: Pick<EditorProps, 'record' | 'lib' | 'setBuild'>) {
  const injuries = record.build.injuries
  const entries = [...lib.tables.injuries.all].sort(byName).map((i) => toEntry(i, () => []))
  return (
    <>
      <h3>Permanent injuries</h3>
      <ul className="entries">
        {injuries.map((id, n) => {
          const inj = lib.tables.injuries.byId.get(id)
          return (
            <Entry key={`${id}-${n}`} name={inj?.name ?? 'Unknown injury'} description={inj?.description}>
              <button
                type="button"
                className="danger"
                aria-label="Remove injury"
                onClick={() => setBuild((b) => ({ ...b, injuries: b.injuries.filter((_, k) => k !== n) }))}
              >
                ×
              </button>
            </Entry>
          )
        })}
      </ul>
      <details>
        <summary>Add an injury</summary>
        <Picker entries={entries} selected={injuries} addOnly onToggle={(id) => setBuild((b) => ({ ...b, injuries: [...b.injuries, id] }))} />
      </details>
    </>
  )
}

export function UsedBox({ used, name, onChange }: { used: boolean; name: string; onChange: (v: boolean) => void }) {
  return (
    <input type="checkbox" className="used" checked={used} aria-label={`${name} used this scenario`} onChange={(e) => onChange(e.target.checked)} />
  )
}
