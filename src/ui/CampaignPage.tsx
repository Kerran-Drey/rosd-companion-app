import { useState } from 'react'
import { computeCampaign, type Scenario } from '../engine/campaign.ts'
import type { LibraryState } from './useLibrary.ts'

/** A first look at the GM tab: party XP and level from the scenario log. */
export function CampaignPage({ state }: { state: LibraryState }) {
  const [highestLevel, setHighestLevel] = useState(0)
  const [currentXp, setCurrentXp] = useState(0)
  const [scenarios, setScenarios] = useState<Scenario[]>([{ title: '', xp: 0 }])
  const rules = state.library.rules

  if (!rules) {
    return (
      <section>
        <h2>Campaign</h2>
        <p>Load your rules tables in the content library first. The XP costs come from your own rulebook.</p>
      </section>
    )
  }

  const filled = scenarios.filter((s) => s.title.trim() || s.xp)
  const result = computeCampaign({ highestLevel, currentXp, scenarios: filled }, rules)
  const update = (i: number, patch: Partial<Scenario>) =>
    setScenarios((xs) => {
      const next = xs.map((s, n) => (n === i ? { ...s, ...patch } : s))
      const last = next[next.length - 1]
      return last.title.trim() || last.xp ? [...next, { title: '', xp: 0 }] : next
    })

  return (
    <section>
      <h2>Campaign</h2>
      <div className="grid2">
        <label>
          Highest ranger level when you started tracking
          <input type="number" min={0} value={highestLevel} onChange={(e) => setHighestLevel(Number(e.target.value) || 0)} />
        </label>
        <label>
          Party XP past that level
          <input type="number" min={0} value={currentXp} onChange={(e) => setCurrentXp(Number(e.target.value) || 0)} />
        </label>
      </div>

      <div className="summary">
        <div>
          <span className="big">{result.party.level}</span> party level
        </div>
        <div>
          <span className="big">{result.party.xp}</span> party XP
        </div>
        <div>
          <span className="big">{result.party.toNextLevel ?? '–'}</span> XP to next level
        </div>
      </div>

      <h3>Scenario log</h3>
      <table className="log">
        <thead>
          <tr>
            <th>#</th>
            <th>Title</th>
            <th>XP gained</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {scenarios.map((s, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>
                <input aria-label={`Scenario ${i + 1} title`} value={s.title} onChange={(e) => update(i, { title: e.target.value })} />
              </td>
              <td>
                <input
                  aria-label={`Scenario ${i + 1} XP`}
                  type="number"
                  value={s.xp || ''}
                  onChange={(e) => update(i, { xp: Number(e.target.value) || 0 })}
                />
              </td>
              <td>{i < filled.length ? result.runningTotals[i] : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">Saving campaigns and sharing them with your party comes in a later version.</p>
    </section>
  )
}
