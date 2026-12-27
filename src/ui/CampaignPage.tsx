import { useState, type CSSProperties } from 'react'
import { computeCampaign } from '../engine/campaign.ts'
import type { CampaignState } from '../storage/table.ts'
import { ThemePicker } from './rangers/ThemePicker.tsx'
import { DEFAULT_THEME, themeById } from './themes.ts'
import type { LibraryState } from './useLibrary.ts'

type Entry = CampaignState['scenarios'][number]
const blank = (): Entry => ({ title: '', xp: 0 })
const isBlank = (s: Entry) => !s.title.trim() && !s.xp && !s.notes?.trim()

/** The GM tab: party XP and level from the scenario log, kept on the device. */
export function CampaignPage({
  state,
  campaign,
  setCampaign,
  linked,
}: {
  state: LibraryState
  campaign: CampaignState
  setCampaign: (f: (c: CampaignState) => CampaignState) => void
  linked: boolean
}) {
  const [openNotes, setOpenNotes] = useState<number>()
  const [openColors, setOpenColors] = useState<number>()
  const rules = state.library.rules

  if (!rules) {
    return (
      <section>
        <h2>Campaign</h2>
        <p>Load your rules tables in the content library first. The XP costs come from your own rulebook.</p>
      </section>
    )
  }

  // Always show one blank row at the end to type into.
  const rows = [...campaign.scenarios]
  while (rows.length && isBlank(rows[rows.length - 1])) rows.pop()
  const filled = rows.length
  rows.push(blank())
  const result = computeCampaign({ ...campaign, scenarios: campaign.scenarios.slice(0, filled) }, rules)

  const update = (i: number, patch: Partial<Entry>) =>
    setCampaign((c) => {
      const list = [...c.scenarios]
      while (list.length <= i) list.push(blank())
      list[i] = { ...list[i], ...patch }
      while (list.length && isBlank(list[list.length - 1])) list.pop()
      return { ...c, scenarios: list }
    })

  return (
    <section>
      <h2>Campaign</h2>
      <div className="grid2">
        <label>
          Highest ranger level when you started tracking
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={campaign.highestLevel}
            onChange={(e) => setCampaign((c) => ({ ...c, highestLevel: Math.max(0, Number(e.target.value) || 0) }))}
          />
        </label>
        <label>
          Party XP past that level
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={campaign.currentXp}
            onChange={(e) => setCampaign((c) => ({ ...c, currentXp: Math.max(0, Number(e.target.value) || 0) }))}
          />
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
      <p className="muted">Every ranger gains the XP listed here and levels up from their own starting level.</p>
      <ol className="scenario-log">
        {rows.map((s, i) => (
          <li key={i} className={i < filled ? 'log-entry' : 'log-entry log-new'} style={{ '--log-band': themeById(s.color).light.accent } as CSSProperties}>
            <div className="log-head">
              <span className="log-number">{i + 1}</span>
              <input aria-label={`Scenario ${i + 1} title`} placeholder="Title" value={s.title} onChange={(e) => update(i, { title: e.target.value })} />
              <input
                aria-label={`Scenario ${i + 1} XP`}
                className="xp-input"
                type="number"
                inputMode="numeric"
                placeholder="0"
                value={s.xp || ''}
                onChange={(e) => update(i, { xp: Number(e.target.value) || 0 })}
              />
              <span aria-hidden="true">XP</span>
            </div>
            <div className="log-body">
              <div className="row">
                <div className="log-actions">
                  <button
                    type="button"
                    className="link"
                    aria-expanded={openNotes === i || !!s.notes}
                    onClick={() => setOpenNotes(openNotes === i ? undefined : i)}
                  >
                    {s.notes ? 'Notes' : 'Add notes'}
                  </button>
                  {i < filled && (
                    <button type="button" className="log-color" aria-expanded={openColors === i} onClick={() => setOpenColors(openColors === i ? undefined : i)}>
                      <span className="log-dot" aria-hidden />
                      Colour
                    </button>
                  )}
                </div>
                {i < filled && <span className="muted">total {result.runningTotals[i]}</span>}
              </div>
              {i < filled && openColors === i && (
                <ThemePicker
                  legend={`Colour of scenario ${i + 1}`}
                  value={s.color}
                  onChange={(id) => update(i, { color: id === DEFAULT_THEME.id ? undefined : id })}
                />
              )}
              {(openNotes === i || !!s.notes) && (
                <textarea
                  aria-label={`Scenario ${i + 1} notes`}
                  rows={3}
                  placeholder="What happened, who was injured, loot found…"
                  value={s.notes ?? ''}
                  onChange={(e) => update(i, { notes: e.target.value })}
                />
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="muted">{linked ? 'The log is shared with the linked party.' : 'The log is saved on this device.'}</p>
    </section>
  )
}
