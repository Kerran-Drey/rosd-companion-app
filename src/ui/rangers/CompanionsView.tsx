import { Fragment, useState } from 'react'
import { companionBudget, computeCompanion, needsChoice } from '../../engine/companion.ts'
import { POISON_NOTE } from '../../engine/ranger.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS, type SkillKey } from '../../engine/types.ts'
import { newCompanion, type CompanionRecord } from '../../storage/rangers.ts'
import { ConfirmButton, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { Portrait, PortraitButtons } from '../Portrait.tsx'
import { IdField, SheetTop } from '../SheetTop.tsx'
import { SlotList } from './Gear.tsx'
import { ThemePicker } from './ThemePicker.tsx'
import { AddAbility, AddTrait, CompanionAbilities, CompanionTraits } from './CompanionParts.tsx'
import { companionCards } from '../../print/cards.ts'
import { CardPages } from '../print/CardPages.tsx'
import { PrintButton } from '../print/PrintButton.tsx'
import { PrintCompanionSheet } from '../print/PrintSheets.tsx'
import { themeStyle } from '../themes.ts'
import {
  byName,
  companionSkillGains,
  generalTraitRules,
  printItemTags,
  rewardLabel,
  STARTING_SKILL_LABEL,
  startingCompanionSkills,
  toEntry,
  type EditorProps,
} from './shared.ts'

/** The ranger's companions, their stat lines and the recruitment budget. */
export function CompanionsView({ record, sheet, lib, rules, setRecord, openIndex }: EditorProps & { openIndex?: number }) {
  const [adding, setAdding] = useState(record.companions.length === 0)
  const sheets = record.companions.map((c) => computeCompanion(c, lib, rules))
  const budget = companionBudget(sheets, sheet.recruitment.totalRecruitmentPoints, sheet.recruitment.maxCompanions)
  const setCompanion = (n: number, f: (c: CompanionRecord) => CompanionRecord) =>
    setRecord((r) => ({
      ...r,
      companions: r.companions.map((c, k) => (k === n ? f(c) : c)),
    }))
  const entries = [...lib.tables.companions.all]
    .sort(byName)
    .map((c) => toEntry(c, (x) => (x.recruitmentCost === null ? [] : [`${fmt(x.recruitmentCost)} RP`])))
  const injuries = [...lib.tables.injuries.all].sort(byName)
  const heroic = lib.tables.abilities.all.filter((a) => !a.isSpell).sort(byName)
  // Without trait rules loaded (such as the core book alone) companions show no traits section.
  const showTraits = generalTraitRules(lib).traits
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
        const theme = themeStyle(c.theme ?? record.theme)
        const startingSkills = startingCompanionSkills(cs, c.startingSkill)
        const skillGains = companionSkillGains(cs)
        const hasStartingSkill = cs.startingSkillOptions.length > 0
        const startingSkill = cs.startingSkillOptions.find((k) => k === c.startingSkill)
        const setChoice = (points: number, v: string) =>
          setCompanion(n, (x) => {
            const choices = { ...x.progressionChoices }
            if (v) choices[String(points)] = v
            else delete choices[String(points)]
            return { ...x, progressionChoices: choices }
          })
        return (
          <Fragment key={n}>
            <details className="companion char-sheet themed" style={theme} open={record.companions.length === 1 || n === openIndex}>
              <summary className="companion-summary">
                {c.portrait && <Portrait src={c.portrait} name={c.name || cs.companion?.name || ''} size={40} />}
                {c.name || cs.companion?.name || 'Companion'}
                {c.name && cs.companion && <span className="cs-summary-sub"> · {cs.companion.name}</span>}
                {health !== undefined && (
                  <span className="cs-summary-sub">
                    {' '}
                    · Health {health - c.wounds}/{health}
                  </span>
                )}
              </summary>
              <SheetTop portrait={c.portrait} name={c.name || cs.companion?.name || ''}>
                <dl className="cs-id">
                  <IdField label={<label htmlFor={`companion-name-${n}`}>Name</label>} cols={3} name>
                    <input
                      id={`companion-name-${n}`}
                      value={c.name}
                      placeholder={cs.companion?.name}
                      onChange={(e) => setCompanion(n, (x) => ({ ...x, name: e.target.value }))}
                    />
                  </IdField>
                  <IdField label="Type" cols={3}>
                    {cs.companion?.name ?? 'Unknown'}
                  </IdField>
                </dl>
                <table className="cs-stats">
                  <thead>
                    <tr>
                      {STAT_KEYS.map((k) => (
                        <th key={k} scope="col">
                          {STAT_LABELS[k]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {STAT_KEYS.map((k) => {
                        const v = cs.stats[k]
                        return (
                          <td key={k} className={v !== cs.companion?.stats[k] ? 'changed' : undefined}>
                            <span className="stat-value">{v === null || v === undefined ? '–' : fmt(v)}</span>
                          </td>
                        )
                      })}
                    </tr>
                  </tbody>
                </table>
                {health !== undefined && (
                  <div className="cs-health">
                    <Stepper
                      label={<strong>Current health</strong>}
                      value={health - c.wounds}
                      min={-99}
                      max={health}
                      hint={`of ${fmt(health)}`}
                      onChange={(v) =>
                        setCompanion(n, (x) => ({
                          ...x,
                          wounds: Math.max(0, health - v),
                        }))
                      }
                    />
                  </div>
                )}
              </SheetTop>
              {c.poisoned && <p className="note">{POISON_NOTE}</p>}
              <div className="cs-grid">
                {showTraits && (
                  <CompanionTraits
                    traits={cs.traits}
                    list={cs.traitList}
                    onChange={(traits) => setCompanion(n, (x) => ({ ...x, traits }))}
                  />
                )}
                <CompanionAbilities
                  wide={!showTraits}
                  abilities={cs.abilities}
                  notes={cs.spellNotes}
                  used={c.usedAbilities}
                  onUsed={(usedAbilities) => setCompanion(n, (x) => ({ ...x, usedAbilities }))}
                  onRemoveAdded={(k) =>
                    setCompanion(n, (x) => ({
                      ...x,
                      extraAbilities: x.extraAbilities.filter((_, j) => j !== k),
                    }))
                  }
                />
                <section className="cs-sec">
                  <h4 className="cs-band">Status</h4>
                  <div className="cs-status">
                    <Toggle label="Poisoned" checked={c.poisoned} onChange={(v) => setCompanion(n, (x) => ({ ...x, poisoned: v }))} />
                    <Toggle label="Diseased" checked={c.diseased} onChange={(v) => setCompanion(n, (x) => ({ ...x, diseased: v }))} />
                    <Toggle
                      label="Badly wounded"
                      checked={c.badlyWounded}
                      onChange={(v) => setCompanion(n, (x) => ({ ...x, badlyWounded: v }))}
                    />
                    <Stepper label="Hunger level" value={c.hunger} onChange={(v) => setCompanion(n, (x) => ({ ...x, hunger: v }))} />
                    <label>
                      Add a permanent injury
                      <select
                        value=""
                        onChange={(e) => {
                          const id = e.target.value
                          if (id)
                            setCompanion(n, (x) => ({
                              ...x,
                              injuries: [...x.injuries, id],
                            }))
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
                                onClick={() =>
                                  setCompanion(n, (x) => ({
                                    ...x,
                                    injuries: x.injuries.filter((_, j) => j !== k),
                                  }))
                                }
                              >
                                ×
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
                <section className="cs-sec">
                  <h4 className="cs-band">Skills</h4>
                  <div className="cs-pad">
                    {startingSkills.length > 0 ? <p>{startingSkills.join(', ')}</p> : <p className="muted">None listed.</p>}
                    {skillGains.length > 0 && (
                      <p>
                        <strong>Now:</strong> {skillGains.join(', ')}
                      </p>
                    )}
                  </div>
                </section>
              </div>
              <section className="cs-sec cs-items">
                <h4 className="cs-band">Items</h4>
                <div className="cs-pad">
                  <SlotList
                    gear={cs.gear}
                    slots={cs.slots}
                    usesSpent={c.usesSpent}
                    lib={lib}
                    atTable
                    freeText
                    held={c}
                    spellbook={cs.spellbook}
                    rings={cs.rings}
                    onHeld={(patch) => setCompanion(n, (x) => ({ ...x, ...patch }))}
                    onChange={(gear, usesSpent, ringSpellIds) => setCompanion(n, (x) => ({ ...x, gear, usesSpent, ringSpellIds }))}
                  />
                </div>
              </section>
              <section className="cs-sec progression">
                <h4 className="cs-band">
                  Progression · {c.progressionPoints} points
                  {((hasStartingSkill && !startingSkill) || cs.progression.steps.some((x) => x.pending)) && <span> · choose a reward</span>}
                </h4>
                <div className="cs-pad">
                  <Stepper
                    label="Progression points"
                    value={c.progressionPoints}
                    hint={cs.progression.next === undefined ? undefined : `next reward at ${cs.progression.next}`}
                    onChange={(v) =>
                      setCompanion(n, (x) => ({
                        ...x,
                        progressionPoints: Math.max(0, v),
                      }))
                    }
                  />
                  {(hasTable || hasStartingSkill) && (
                    <details className="progression-table">
                      <summary>Progression table</summary>
                      <ul className="progression-steps">
                        {hasStartingSkill && (
                          <li className={startingSkill ? 'reached' : 'pending'}>
                            <span className="progression-points">0</span>
                            <span className="progression-reward">
                              {STARTING_SKILL_LABEL}
                              <select
                                aria-label={STARTING_SKILL_LABEL}
                                value={startingSkill ?? ''}
                                onChange={(e) => setCompanion(n, (x) => ({ ...x, startingSkill: (e.target.value || undefined) as SkillKey | undefined }))}
                              >
                                <option value="">Choose…</option>
                                {cs.startingSkillOptions.map((k) => (
                                  <option key={k} value={k}>
                                    {SKILL_LABELS[k]}
                                  </option>
                                ))}
                              </select>
                            </span>
                            <span aria-hidden="true">{startingSkill ? '✓' : '!'}</span>
                          </li>
                        )}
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
                    </details>
                  )}
                  {!hasTable && (
                    <p className="muted">
                      No progression table found, so rewards are not applied yet. Import your sheet's GM tab in the Content tab and its
                      progression table is read automatically, or record stat changes below.
                    </p>
                  )}
                </div>
              </section>
              <div className="cs-pad stack">
                <details>
                  <summary>Other stat adjustments</summary>
                  <p className="muted">
                    For changes the app does not track. The stat line already counts the starting equipment, so use this if a gear swap changes a
                    stat.
                  </p>
                  {STAT_KEYS.map((k) => (
                    <Stepper
                      key={k}
                      label={STAT_LABELS[k]}
                      value={c.progression[k] ?? 0}
                      onChange={(v) =>
                        setCompanion(n, (x) => ({
                          ...x,
                          progression: { ...x.progression, [k]: v },
                        }))
                      }
                    />
                  ))}
                  <div className="actions wrap add-extras">
                    {showTraits && (
                      <AddTrait list={cs.traitList} lib={lib} onChange={(traits) => setCompanion(n, (x) => ({ ...x, traits }))} />
                    )}
                    <AddAbility
                      lib={lib}
                      onAdd={(id) => setCompanion(n, (x) => ({ ...x, extraAbilities: [...x.extraAbilities, id] }))}
                    />
                  </div>
                </details>
                <Warnings warnings={cs.warnings.filter((w) => w.code !== 'condition.poisoned' && w.code !== 'companion.progressionChoice')} />
                <ConfirmButton
                  onConfirm={() =>
                    setRecord((r) => ({
                      ...r,
                      companions: r.companions.filter((_, k) => k !== n),
                    }))
                  }
                >
                  Dismiss companion
                </ConfirmButton>
              </div>
            </details>
            <div className="sheet-actions themed" style={theme}>
              <PortraitButtons src={c.portrait} onChange={(portrait) => setCompanion(n, (x) => ({ ...x, portrait }))} />
              <PrintButton
                title={`${c.name || cs.companion?.name || 'Companion'} sheet and cards`}
                style={theme}
                render={() => (
                  <>
                    <PrintCompanionSheet companion={c} sheet={cs} ranger={record.build.name} {...{ lib, showTraits }} />
                    <CardPages cards={companionCards(cs, c, lib, printItemTags)} />
                  </>
                )}
              />
              <details>
                <summary>Colour scheme</summary>
                <ThemePicker value={c.theme ?? record.theme} onChange={(id) => setCompanion(n, (x) => ({ ...x, theme: id }))} />
              </details>
            </div>
          </Fragment>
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
              setRecord((r) => ({
                ...r,
                companions: [...r.companions, newCompanion(id, '')],
              }))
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
