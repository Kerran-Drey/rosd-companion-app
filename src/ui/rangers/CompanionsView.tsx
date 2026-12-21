import { useState } from 'react'
import { companionBudget, computeCompanion, needsChoice, type CompanionGear } from '../../engine/companion.ts'
import { POISON_NOTE } from '../../engine/ranger.ts'
import type { CompanionProgressionRow } from '../../engine/rules.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS } from '../../engine/types.ts'
import { newCompanion, type CompanionRecord } from '../../storage/rangers.ts'
import { ConfirmButton, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { Portrait } from '../Portrait.tsx'
import { byName, itemTags, toEntry, type EditorProps } from './shared.ts'

/** A progression reward in the app's own words, built from the rules table's numbers. */
function rewardLabel(row: CompanionProgressionRow): string {
  const plus = `+${fmt(row.amount)}`
  switch (row.reward) {
    case 'fightOrShoot':
      return `${plus} Fight or Shoot`
    case 'skill':
      return `${plus} to one skill${row.max === undefined ? '' : ` (up to +${fmt(row.max)})`}`
    case 'heroicAbility':
      return 'One heroic ability'
    default:
      return `${plus} ${STAT_LABELS[row.reward]}`
  }
}

/** The ranger's companions, their stat lines and the recruitment budget. */
export function CompanionsView({ record, sheet, lib, rules, setRecord, openIndex }: EditorProps & { openIndex?: number }) {
  const [adding, setAdding] = useState(record.companions.length === 0)
  const sheets = record.companions.map((c) => computeCompanion(c, lib, rules))
  const budget = companionBudget(sheets, sheet.recruitment.totalRecruitmentPoints, sheet.recruitment.maxCompanions)
  const setCompanion = (n: number, f: (c: CompanionRecord) => CompanionRecord) =>
    setRecord((r) => ({ ...r, companions: r.companions.map((c, k) => (k === n ? f(c) : c)) }))
  const entries = [...lib.tables.companions.all]
    .sort(byName)
    .map((c) => toEntry(c, (x) => (x.recruitmentCost === null ? [] : [`${fmt(x.recruitmentCost)} RP`])))
  const injuries = [...lib.tables.injuries.all].sort(byName)
  const heroic = lib.tables.abilities.all.filter((a) => !a.isSpell).sort(byName)
  const itemEntries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))
  const hasTable = (rules.companionProgression?.length ?? 0) > 0

  return (
    <div className="stack">
      <div className="summary">
        <div>
          <span className="big">{fmt(budget.remaining)}</span> of {fmt(sheet.recruitment.totalRecruitmentPoints)} RP left
        </div>
        <div>
          <span className="big">{budget.count}</span> of {sheet.recruitment.maxCompanions} companions
        </div>
      </div>
      <Warnings warnings={budget.warnings} />

      {sheets.map((cs, n) => {
        const c = record.companions[n]
        const health = typeof cs.stats.health === 'number' ? cs.stats.health : undefined
        const skillGains = cs.progression.steps
          .filter((x) => x.reached && x.row.reward === 'skill' && x.choice)
          .map((x) => x.choice as (typeof SKILL_KEYS)[number])
          .filter((k, i, all) => all.indexOf(k) === i)
          .map((k) => `${SKILL_LABELS[k]} +${fmt(cs.skills[k] ?? 0)}`)
        const setChoice = (points: number, v: string) =>
          setCompanion(n, (x) => {
            const choices = { ...x.progressionChoices }
            if (v) choices[String(points)] = v
            else delete choices[String(points)]
            return { ...x, progressionChoices: choices }
          })
        return (
          <details key={n} className="card companion" open={record.companions.length === 1 || n === openIndex}>
            <summary className="companion-summary">
              <Portrait src={c.portrait} name={c.name || cs.companion?.name || ''} size={40} />
              {c.name || cs.companion?.name || 'Companion'}
              {c.name && cs.companion && <span className="muted"> · {cs.companion.name}</span>}
              {health !== undefined && (
                <span className="muted">
                  {' '}
                  · Health {health - c.wounds}/{health}
                </span>
              )}
            </summary>
            <div className="companion-head">
              <Portrait
                src={c.portrait}
                name={c.name || cs.companion?.name || ''}
                onChange={(portrait) => setCompanion(n, (x) => ({ ...x, portrait }))}
              />
              <label>
                Name
                <input
                  value={c.name}
                  placeholder={cs.companion?.name}
                  onChange={(e) => setCompanion(n, (x) => ({ ...x, name: e.target.value }))}
                />
              </label>
            </div>
            <div className="stats">
              {STAT_KEYS.map((k) => {
                const v = cs.stats[k]
                return (
                  <div key={k} className={v !== cs.companion?.stats[k] ? 'stat changed' : 'stat'}>
                    <span className="stat-label">{STAT_LABELS[k]}</span>
                    <span className="stat-value">{v === null || v === undefined ? '–' : fmt(v)}</span>
                  </div>
                )
              })}
            </div>
            {cs.companion?.traitsAndSkills && <p className="muted">{cs.companion.traitsAndSkills}</p>}
            {skillGains.length > 0 && (
              <p className="muted">
                <strong>Skills now:</strong> {skillGains.join(', ')}
              </p>
            )}
            {cs.companion?.spells && (
              <p className="muted">
                <strong>Spells:</strong> {cs.companion.spells}
              </p>
            )}
            {cs.abilities.length > 0 && (
              <ul className="entries">
                {cs.abilities.map((a) => (
                  <li key={a.id} className="entry">
                    <strong>{a.name}</strong>
                    {a.description && <div className="muted">{a.description}</div>}
                  </li>
                ))}
              </ul>
            )}
            <CompanionGearList
              gear={cs.gear}
              lib={lib}
              itemEntries={itemEntries}
              onChange={(gear) => setCompanion(n, (x) => ({ ...x, gear }))}
            />
            <div className="stack">
              {health !== undefined && (
                <Stepper
                  label="Health now"
                  value={health - c.wounds}
                  min={-99}
                  max={health}
                  hint={`of ${fmt(health)}`}
                  onChange={(v) => setCompanion(n, (x) => ({ ...x, wounds: Math.max(0, health - v) }))}
                />
              )}
              <Toggle label="Poisoned" checked={c.poisoned} onChange={(v) => setCompanion(n, (x) => ({ ...x, poisoned: v }))} />
              {c.poisoned && <p className="note">{POISON_NOTE}</p>}
              <Toggle label="Diseased" checked={c.diseased} onChange={(v) => setCompanion(n, (x) => ({ ...x, diseased: v }))} />
              <Toggle label="Badly wounded" checked={c.badlyWounded} onChange={(v) => setCompanion(n, (x) => ({ ...x, badlyWounded: v }))} />
              <Stepper label="Hunger" value={c.hunger} onChange={(v) => setCompanion(n, (x) => ({ ...x, hunger: v }))} />
              <Toggle label="Endures hardship" checked={c.hardy} onChange={(v) => setCompanion(n, (x) => ({ ...x, hardy: v }))} />
              <details className="progression">
                <summary>
                  Progression · {c.progressionPoints} points
                  {cs.progression.steps.some((x) => x.pending) && <span className="over"> · choose a reward</span>}
                </summary>
                <Stepper
                  label="Progression points"
                  value={c.progressionPoints}
                  hint={cs.progression.next === undefined ? undefined : `next reward at ${cs.progression.next}`}
                  onChange={(v) => setCompanion(n, (x) => ({ ...x, progressionPoints: Math.max(0, v) }))}
                />
                {hasTable ? (
                  <ul className="progression-steps">
                    {cs.progression.steps.map(({ row, reached, choice, pending }) => (
                      <li key={row.points} className={reached ? (pending ? 'pending' : 'reached') : 'muted'}>
                        <span className="progression-points">{row.points}</span>
                        <span className="progression-reward">
                          {rewardLabel(row)}
                          {reached && needsChoice(row) && (
                            <select
                              aria-label={`Reward for ${row.points} points`}
                              value={choice ?? ''}
                              onChange={(e) => setChoice(row.points, e.target.value)}
                            >
                              <option value="">Choose…</option>
                              {row.reward === 'fightOrShoot' &&
                                (['fight', 'shoot'] as const).map((k) => (
                                  <option key={k} value={k}>
                                    {STAT_LABELS[k]}
                                  </option>
                                ))}
                              {row.reward === 'skill' &&
                                SKILL_KEYS.map((k) => (
                                  <option key={k} value={k}>
                                    {SKILL_LABELS[k]}
                                  </option>
                                ))}
                              {row.reward === 'heroicAbility' &&
                                heroic.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                  </option>
                                ))}
                            </select>
                          )}
                        </span>
                        <span aria-hidden="true">{reached ? (pending ? '!' : '✓') : ''}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">
                    No progression table found, so rewards are not applied yet. Import your sheet's GM tab in the Content tab and its
                    progression table is read automatically, or record stat changes below.
                  </p>
                )}
              </details>
              <details>
                <summary>Other stat adjustments</summary>
                <p className="muted">For changes the app does not track, such as a gear swap that changes a stat.</p>
                {STAT_KEYS.map((k) => (
                  <Stepper
                    key={k}
                    label={STAT_LABELS[k]}
                    value={c.progression[k] ?? 0}
                    onChange={(v) => setCompanion(n, (x) => ({ ...x, progression: { ...x.progression, [k]: v } }))}
                  />
                ))}
              </details>
              <label>
                Add a permanent injury
                <select
                  value=""
                  onChange={(e) => {
                    const id = e.target.value
                    if (id) setCompanion(n, (x) => ({ ...x, injuries: [...x.injuries, id] }))
                  }}
                >
                  <option value="">Pick one…</option>
                  {injuries.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </label>
              {c.injuries.length > 0 && (
                <ul className="entries">
                  {c.injuries.map((id, k) => (
                    <li key={`${id}-${k}`} className="entry">
                      <div className="entry-head">
                        <span>{lib.tables.injuries.byId.get(id)?.name ?? 'Unknown injury'}</span>
                        <button
                          type="button"
                          className="danger"
                          aria-label="Remove injury"
                          onClick={() => setCompanion(n, (x) => ({ ...x, injuries: x.injuries.filter((_, j) => j !== k) }))}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Warnings warnings={cs.warnings.filter((w) => w.code !== 'condition.poisoned' && w.code !== 'companion.progressionChoice')} />
              <ConfirmButton onConfirm={() => setRecord((r) => ({ ...r, companions: r.companions.filter((_, k) => k !== n) }))}>
                Dismiss companion
              </ConfirmButton>
            </div>
          </details>
        )
      })}

      {adding ? (
        <div className="card">
          <div className="row">
            <strong>Recruit a companion</strong>
            {record.companions.length > 0 && (
              <button type="button" onClick={() => setAdding(false)}>
                Done
              </button>
            )}
          </div>
          <Picker
            entries={entries}
            selected={record.companions.map((c) => c.companionId)}
            addOnly
            placeholder="Search companions"
            onToggle={(id) => {
              setRecord((r) => ({ ...r, companions: [...r.companions, newCompanion(id, '')] }))
              setAdding(false)
            }}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)}>
          Recruit a companion
        </button>
      )}
    </div>
  )
}

/** A companion's gear: starts from its listing, then items can be removed and added like a ranger's. */
function CompanionGearList({
  gear,
  lib,
  itemEntries,
  onChange,
}: {
  gear: CompanionGear[]
  lib: EditorProps['lib']
  itemEntries: ReturnType<typeof toEntry>[]
  onChange: (gear: CompanionGear[]) => void
}) {
  const [adding, setAdding] = useState(false)
  const [other, setOther] = useState('')
  return (
    <details className="companion-gear">
      <summary>
        <strong>Gear:</strong> {gear.length ? gear.map((g) => (g.itemId && lib.tables.items.byId.get(g.itemId)?.name) || g.name).join(', ') : 'none'}
      </summary>
      <ul className="entries">
        {gear.map((g, k) => {
          const item = g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined
          return (
            <li key={`${g.name}-${k}`} className="entry">
              <div className="entry-head">
                <span>{item?.name ?? g.name}</span>
                <button type="button" className="danger" aria-label={`Remove ${item?.name ?? g.name}`} onClick={() => onChange(gear.filter((_, j) => j !== k))}>
                  ×
                </button>
              </div>
              {item?.description && <div className="muted">{item.description}</div>}
            </li>
          )
        })}
      </ul>
      {adding ? (
        <div className="stack">
          <Picker
            entries={itemEntries}
            selected={gear.flatMap((g) => (g.itemId ? [g.itemId] : []))}
            addOnly
            placeholder="Search items to add"
            onToggle={(id) => {
              const item = lib.tables.items.byId.get(id)
              if (item) onChange([...gear, { name: item.name, itemId: id }])
            }}
          />
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              if (other.trim()) onChange([...gear, { name: other.trim() }])
              setOther('')
            }}
          >
            <input aria-label="Other gear" placeholder="Other gear" value={other} onChange={(e) => setOther(e.target.value)} />
            <button type="submit">Add</button>
          </form>
          <button type="button" onClick={() => setAdding(false)}>
            Done
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)}>
          Add gear
        </button>
      )}
      <p className="muted">The companion's stat line already counts its starting gear. If a swap changes a stat, use Other stat adjustments.</p>
    </details>
  )
}
