import { useState } from 'react'
import { companionBudget, computeCompanion } from '../../engine/companion.ts'
import { POISON_NOTE } from '../../engine/ranger.ts'
import { STAT_KEYS, STAT_LABELS } from '../../engine/types.ts'
import { newCompanion, type CompanionRecord } from '../../storage/rangers.ts'
import { ConfirmButton, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { Portrait } from '../Portrait.tsx'
import { byName, toEntry, type EditorProps } from './shared.ts'

/** The ranger's companions, their stat lines and the recruitment budget. */
export function CompanionsView({ record, sheet, lib, rules, setRecord }: EditorProps) {
  const [adding, setAdding] = useState(record.companions.length === 0)
  const sheets = record.companions.map((c) => computeCompanion(c, lib, rules))
  const budget = companionBudget(sheets, sheet.recruitment.totalRecruitmentPoints, sheet.recruitment.maxCompanions)
  const setCompanion = (n: number, f: (c: CompanionRecord) => CompanionRecord) =>
    setRecord((r) => ({ ...r, companions: r.companions.map((c, k) => (k === n ? f(c) : c)) }))
  const entries = [...lib.tables.companions.all]
    .sort(byName)
    .map((c) => toEntry(c, (x) => (x.recruitmentCost === null ? [] : [`${fmt(x.recruitmentCost)} RP`])))
  const injuries = [...lib.tables.injuries.all].sort(byName)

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
        return (
          <details key={n} className="card companion" open={record.companions.length === 1}>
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
            {cs.companion?.gear && (
              <p className="muted">
                <strong>Gear:</strong> {cs.companion.gear}
              </p>
            )}
            {cs.companion?.spells && (
              <p className="muted">
                <strong>Spells:</strong> {cs.companion.spells}
              </p>
            )}
            <div className="stack">
              <Portrait
                src={c.portrait}
                name={c.name || cs.companion?.name || ''}
                onChange={(portrait) => setCompanion(n, (x) => ({ ...x, portrait }))}
              />
              <label>
                Name
                <input value={c.name} onChange={(e) => setCompanion(n, (x) => ({ ...x, name: e.target.value }))} />
              </label>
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
              <details>
                <summary>Progression</summary>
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
              <Warnings warnings={cs.warnings.filter((w) => w.code !== 'condition.poisoned')} />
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
