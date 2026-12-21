import { formatWithDamage } from '../../engine/ranger.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS, type StatKey } from '../../engine/types.ts'
import { Entry, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { abilityTags, byName, itemTags, toEntry, type EditorProps } from './shared.ts'

/** The ranger at the table: stats, health, conditions, skills, gear and notes. */
export function SheetView({ record, sheet, lib, setRecord, setBuild }: EditorProps) {
  const { stats, baseStats, damage } = sheet
  const play = record.play
  const health = stats.health - play.wounds
  const cond = record.build.conditions
  const setPlay = (patch: Partial<typeof play>) => setRecord((r) => ({ ...r, play: { ...r.play, ...patch } }))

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
          label="Poisoned or diseased"
          checked={cond.poisonedOrDiseased}
          onChange={(v) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, poisonedOrDiseased: v } }))}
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
      <ul className="entries">
        {sheet.classAbilities.map((a) => (
          <Entry key={`class-${a.name}`} name={a.name} description={a.description} tags={['class']} />
        ))}
        {sheet.abilities.map((a, n) => (
          <Entry key={`${a.id}-${n}`} name={a.name} description={a.description} tags={abilityTags(a)} />
        ))}
        {sheet.abilities.length + sheet.classAbilities.length === 0 && <li className="muted">None yet.</li>}
      </ul>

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

      <h3>
        Gear <span className="muted">({sheet.slots.used} of {sheet.slots.open} slots)</span>
      </h3>
      <ol className="slots">
        {record.build.items.map((id, n) => {
          const item = lib.tables.items.byId.get(id)
          const max = item?.maxUses
          const spent = play.usesSpent[n] ?? 0
          return (
            <li key={`${id}-${n}`} className={n >= sheet.slots.open ? 'over' : undefined}>
              <details>
                <summary>
                  {item?.name ?? 'Unknown item'}
                  {item && itemTags(item).map((t) => <span key={t} className="tag">{t}</span>)}
                </summary>
                {item?.description && <p className="muted">{item.description}</p>}
              </details>
              {max ? (
                <span className="uses" aria-label={`${max - spent} of ${max} uses left`}>
                  {Array.from({ length: max }, (_, u) => (
                    <button
                      key={u}
                      type="button"
                      className={u < max - spent ? 'pip' : 'pip spent'}
                      aria-label={`Use ${u + 1}`}
                      onClick={() => {
                        const len = Math.max(play.usesSpent.length, n + 1)
                        const usesSpent = Array.from({ length: len }, (_, k) => play.usesSpent[k] ?? 0)
                        usesSpent[n] = u < max - spent ? max - u : max - u - 1
                        setPlay({ usesSpent })
                      }}
                    />
                  ))}
                </span>
              ) : null}
            </li>
          )
        })}
        {record.build.items.length === 0 && <li className="muted">No gear. Add it in Build, step 8.</li>}
      </ol>
      {play.usesSpent.some((x) => x > 0) && (
        <button type="button" onClick={() => setPlay({ usesSpent: [] })}>
          Restore all uses
        </button>
      )}

      <Injuries {...{ record, lib, setBuild }} />

      <h3>Recruitment</h3>
      <p>
        <strong>{fmt(sheet.recruitment.totalRecruitmentPoints)}</strong> recruitment points, up to{' '}
        <strong>{sheet.recruitment.maxCompanions}</strong> companions for {record.players} player{record.players === 1 ? '' : 's'}.
      </p>

      <h3>Notes</h3>
      <textarea rows={4} value={play.notes} onChange={(e) => setPlay({ notes: e.target.value })} aria-label="Notes" />

      <Warnings warnings={sheet.warnings} />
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
