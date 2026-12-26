import { useState } from 'react'
import { addScenarioToLog, computeEncounter } from '../engine/campaign.ts'
import type { CampaignState, CurrentScenario, EnemyPortraits } from '../storage/table.ts'
import { emptyScenario } from '../storage/table.ts'
import { ConfirmButton, Picker, Stepper, Toggle } from './components.tsx'
import { byName } from './rangers/shared.ts'
import type { LibraryState } from './useLibrary.ts'
import type { RangersState } from './useRangers.ts'
import { GameCard } from './GameCard.tsx'
import { enemyCard } from '../print/cards.ts'
import { CardPages } from './print/CardPages.tsx'
import { PrintButton } from './print/PrintButton.tsx'
import { fmt } from './util.ts'

/** The scenario being played: enemies on the table, kills, and XP to log. */
export function ScenarioPage({
  state,
  scenario,
  setScenario,
  setCampaign,
  rangers,
  enemyPortraits,
}: {
  state: LibraryState
  /** Portraits the player gave enemy types, by name hash. */
  enemyPortraits: EnemyPortraits
  scenario: CurrentScenario
  setScenario: (f: (s: CurrentScenario) => CurrentScenario) => void
  setCampaign: (f: (c: CampaignState) => CampaignState) => void
  rangers: RangersState
}) {
  const lib = state.library
  const [picking, setPicking] = useState(false)
  const [toRangers, setToRangers] = useState(true)
  const [message, setMessage] = useState<string>()
  const enemies = lib.tables.enemies
  const otherXp = scenario.extraXp.reduce((a, x) => a + x.xp, 0)
  const result = computeEncounter(scenario.enemies, otherXp, enemies.byId)
  const entries = [...enemies.all].sort(byName).map((e) => ({
    id: e.id,
    name: e.name,
    description: e.notes,
    tags: e.xp === null ? [] : [`${fmt(e.xp)} XP`],
  }))

  const setLine = (i: number, killed: number) =>
    setScenario((s) => ({ ...s, enemies: s.enemies.map((l, k) => (k === i ? { ...l, killed } : l)) }))
  const setExtra = (i: number, patch: Partial<CurrentScenario['extraXp'][number]>) =>
    setScenario((s) => ({ ...s, extraXp: s.extraXp.map((x, k) => (k === i ? { ...x, ...patch } : x)) }))

  function sendToCampaign() {
    const xp = result.totalXp
    const lines = result.lines.filter((l) => l.killed > 0).map((l) => `${l.enemy?.name ?? 'Unknown'} ×${l.killed}`)
    const extras = scenario.extraXp.filter((x) => x.xp).map((x) => `${x.label || 'Other'} ${x.xp > 0 ? '+' : ''}${x.xp} XP`)
    const notes = [scenario.notes.trim(), [...lines, ...extras].join(', ')].filter(Boolean).join('\n')
    if (scenario.addedToCampaign) return
    setCampaign((c) => ({ ...c, scenarios: addScenarioToLog(c.scenarios, { title: scenario.title.trim(), xp, notes: notes || undefined }) }))
    setScenario((s) => ({ ...s, addedToCampaign: true }))
    if (toRangers) {
      for (const r of rangers.rangers) rangers.update({ ...r, campaignXp: r.campaignXp + xp }, r)
    }
    const added = [xp ? `${xp} XP` : '', notes ? 'the notes' : ''].filter(Boolean).join(' and ')
    setMessage(`Added ${added} to the campaign log${xp && toRangers && rangers.rangers.length ? ', and the XP to every ranger' : ''}.`)
  }

  return (
    <section className="stack">
      <h2>Current scenario</h2>
      <label>
        Scenario
        <input placeholder="Title" value={scenario.title} onChange={(e) => setScenario((s) => ({ ...s, title: e.target.value }))} />
      </label>

      <section className="panel">
        <div className="panel-head">
          <h3>Enemies</h3>
          {result.lines.some((l) => l.enemy) && (
            <PrintButton
              label="Print cards to PDF"
              title={`${scenario.title.trim() || 'Scenario'} enemy cards`}
              render={() => (
                <CardPages
                  cards={result.lines.flatMap(({ enemy: e }) => (e ? [enemyCard(e, enemyPortraits[e.nameHash], scenario.title.trim())] : []))}
                />
              )}
            />
          )}
        </div>
        <div className="panel-body">
          {scenario.enemies.length === 0 && <p className="muted">No enemies yet. Add the ones on the table to see their stats.</p>}
          <div className="enemy-cards">
            {result.lines.map((l, i) => {
              const e = l.enemy
              return (
                <div key={`${scenario.enemies[i].enemyId}-${i}`} className="enemy">
                  {e ? <GameCard card={enemyCard(e, enemyPortraits[e.nameHash])} /> : <strong>Unknown enemy</strong>}
                  <Stepper label="Defeated" value={l.killed} onChange={(v) => setLine(i, v)} hint={l.xp ? `= ${fmt(l.xp)} XP` : undefined} />
                  <button
                    type="button"
                    className="danger"
                    onClick={() => setScenario((s) => ({ ...s, enemies: s.enemies.filter((_, k) => k !== i) }))}
                  >
                    Remove
                  </button>
                </div>
              )
            })}
          </div>
          {picking ? (
            <div className="card">
              <div className="row">
                <strong>Add enemies</strong>
                <button type="button" onClick={() => setPicking(false)}>
                  Done
                </button>
              </div>
              <Picker
                entries={entries}
                selected={scenario.enemies.map((l) => l.enemyId)}
                onToggle={(id) =>
                  setScenario((s) =>
                    s.enemies.some((l) => l.enemyId === id)
                      ? { ...s, enemies: s.enemies.filter((l) => l.enemyId !== id) }
                      : { ...s, enemies: [...s.enemies, { enemyId: id, killed: 0 }] },
                  )
                }
                placeholder="Search enemies"
              />
            </div>
          ) : (
            <button type="button" onClick={() => setPicking(true)}>
              Add enemies
            </button>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h3>Experience Points</h3>
        </div>
        <div className="panel-body">
          <p className="muted">Objectives, treasure, a calling, or anything else that earns XP.</p>
          {scenario.extraXp.map((x, i) => (
            <div key={i} className="scenario-row">
              <input aria-label="What for" placeholder="What for" value={x.label} onChange={(e) => setExtra(i, { label: e.target.value })} />
              <input
                aria-label="XP"
                className="xp-input"
                type="number"
                inputMode="numeric"
                placeholder="XP"
                value={x.xp || ''}
                onChange={(e) => setExtra(i, { xp: Number(e.target.value) || 0 })}
              />
              <button
                type="button"
                className="danger"
                aria-label="Remove"
                onClick={() => setScenario((s) => ({ ...s, extraXp: s.extraXp.filter((_, k) => k !== i) }))}
              >
                ×
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setScenario((s) => ({ ...s, extraXp: [...s.extraXp, { label: '', xp: 0 }] }))}>
            Add experience points
          </button>
          <div className="summary">
            <div>
              <span className="big">{fmt(result.totalXp - otherXp)}</span> XP from enemies
            </div>
            <div>
              <span className="big">{fmt(otherXp)}</span> XP from other sources
            </div>
            <div>
              <span className="big">{fmt(result.totalXp)}</span> total
            </div>
          </div>
        </div>
      </section>

      <section className="panel panel-notes">
        <div className="panel-head">
          <h3>Notes</h3>
        </div>
        <textarea
          rows={5}
          aria-label="Notes"
          placeholder="Special rules, events, what to remember"
          value={scenario.notes}
          onChange={(e) => setScenario((s) => ({ ...s, notes: e.target.value }))}
        />
      </section>

      <Toggle label="Also add the XP to every ranger" checked={toRangers} onChange={setToRangers} />
      {message && <p role="status">{message}</p>}
      <div className="actions wrap scenario-end">
        <ConfirmButton
          onConfirm={() => {
            setScenario(() => emptyScenario())
            setMessage('Scenario cleared.')
          }}
        >
          Clear scenario
        </ConfirmButton>
        <button
          type="button"
          className="primary"
          disabled={scenario.addedToCampaign || (!result.totalXp && !scenario.notes.trim())}
          onClick={sendToCampaign}
        >
          {scenario.addedToCampaign ? 'Added to the campaign' : 'Add Scenario XP and Notes to the campaign'}
        </button>
      </div>
    </section>
  )
}
