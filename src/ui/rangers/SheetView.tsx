import type { Library } from '../../content/library.ts'
import { POISON_NOTE, formatWithDamage, type RangerSheet } from '../../engine/ranger.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS, type StatKey } from '../../engine/types.ts'
import { Entry, Picker, Stepper, Toggle, Warnings } from '../components.tsx'
import { fmt } from '../util.ts'
import { IdField, SheetTop } from '../SheetTop.tsx'
import { GearEditor } from './Gear.tsx'
import { rangerCards } from '../../print/cards.ts'
import { CardPages } from '../print/CardPages.tsx'
import { PrintButton } from '../print/PrintButton.tsx'
import { PrintRangerSheet } from '../print/PrintSheets.tsx'
import { themeStyle } from '../themes.ts'
import { byName, generalTraitRules, printItemTags, rangerAbilityRows, toEntry, type EditorProps } from './shared.ts'

/** Without trait or limitation rules loaded (such as the core book alone) the section has nothing to show. */
function hasTraitRules(sheet: RangerSheet, lib: Library): boolean {
  const rulesFor = generalTraitRules(lib)
  return rulesFor.traits || rulesFor.limitations || sheet.traits.length + sheet.limitations.length > 0
}

/** The ranger at the table: stats, health, conditions, skills, gear and notes. */
export function SheetView({ record, sheet, lib, rules, logXp, setRecord, setBuild }: EditorProps) {
  const { stats, baseStats, damage } = sheet
  const play = record.play
  const health = stats.health - play.wounds
  const cond = record.build.conditions
  const setPlay = (patch: Partial<typeof play>) => setRecord((r) => ({ ...r, play: { ...r.play, ...patch } }))
  const used = new Set(play.usedAbilities)
  const setUsed = (key: string, v: boolean) =>
    setPlay({ usedAbilities: v ? [...play.usedAbilities.filter((k) => k !== key), key] : play.usedAbilities.filter((k) => k !== key) })
  const abilityRows = rangerAbilityRows(sheet)

  const statValue = (k: StatKey) =>
    k === 'fight' ? formatWithDamage(stats.fight, damage.fight) : k === 'shoot' ? formatWithDamage(stats.shoot, damage.shoot) : fmt(stats[k])

  const showTraits = hasTraitRules(sheet, lib)
  const xp = sheet.xp
  const pct = xp.toNextLevel === undefined ? 100 : Math.round((xp.overflow / (xp.overflow + xp.toNextLevel)) * 100)
  const setCond = (patch: Partial<typeof cond>) => setBuild((b) => ({ ...b, conditions: { ...b.conditions, ...patch } }))

  return (
    <div className="char-sheet">
      <SheetTop portrait={record.portrait} name={record.build.name}>
        <dl className="cs-id">
          <IdField label="Ranger" cols={3} name>
            {record.build.name || 'Unnamed'}
          </IdField>
          <IdField label="Level" cols={1}>
            <span className="cs-num">{sheet.level}</span>
          </IdField>
          <IdField label="Class" cols={2}>
            {sheet.className || (record.build.classId ? '–' : 'Ranger')}
          </IdField>
        </dl>
        <div className="cs-xp">
          <strong>XP</strong>
          <span>
            <span className="cs-num">{xp.xp}</span>
            {xp.toNextLevel !== undefined && <span className="muted"> · {xp.toNextLevel} to next level</span>}
          </span>
          <span className="bar" aria-hidden>
            <span style={{ width: `${pct}%` }} />
          </span>
        </div>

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
                const changed = stats[k] !== baseStats[k]
                return (
                  <td key={k} className={changed ? 'changed' : undefined}>
                    <span className="stat-value">{statValue(k)}</span>
                    {changed && <span className="muted stat-base">base {fmt(baseStats[k])}</span>}
                  </td>
                )
              })}
            </tr>
          </tbody>
        </table>

        <div className="cs-health">
          <Stepper
            label={<strong>Current health</strong>}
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
      </SheetTop>

      {cond.poisoned && (
        <p className="note" role="note">
          {POISON_NOTE}
        </p>
      )}

      <div className="cs-grid">
        <section className={showTraits ? 'cs-sec' : 'cs-sec cs-wide'}>
          <h3 className="cs-band">Heroic Abilities and Spells</h3>
          <ul className="entries cs-rows">
            {abilityRows.map(({ key, name, description, tags }) => (
              <Entry key={key} name={name} description={description} tags={tags} lead={<UsedBox used={used.has(key)} name={name} onChange={(v) => setUsed(key, v)} />} />
            ))}
            {abilityRows.length === 0 && <li className="muted">None yet.</li>}
          </ul>
          {used.size > 0 && (
            <button type="button" className="cs-foot" onClick={() => setPlay({ usedAbilities: [] })}>
              Ready all for a new scenario
            </button>
          )}
        </section>

        {showTraits && (
          <section className="cs-sec">
            <h3 className="cs-band">Traits and Limitations</h3>
            <ul className="entries cs-rows">
              {sheet.traits.map((t) => (
                <Entry key={t.id} name={t.name} description={t.description} />
              ))}
              {sheet.limitations.map((l) => (
                <Entry key={l.id} name={l.name} description={l.description} tags={[l.severity === 'class' ? 'class' : l.severity]} />
              ))}
              {sheet.boughtOffLimitations.map((l) => (
                <Entry key={`off-${l.id}`} name={l.name} description={l.description} tags={['bought off']} />
              ))}
              {sheet.traits.length + sheet.limitations.length === 0 && <li className="muted">None.</li>}
            </ul>
          </section>
        )}

        <section className="cs-sec">
          <h3 className="cs-band">Status</h3>
          <div className="cs-status">
            <Toggle label="Poisoned" checked={cond.poisoned} onChange={(v) => setCond({ poisoned: v })} />
            <Toggle label="Diseased" checked={cond.diseased} onChange={(v) => setCond({ diseased: v })} />
            <Toggle label="Badly wounded" checked={cond.badlyWounded} onChange={(v) => setCond({ badlyWounded: v })} />
            <Stepper label="Hunger level" value={cond.hunger} onChange={(v) => setCond({ hunger: v })} />
            <Injuries {...{ record, lib, setBuild }} />
          </div>
        </section>

        <section className="cs-sec">
          <h3 className="cs-band">Skills</h3>
          <ul className="cs-skills">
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
        </section>
      </div>

      <section className="cs-sec cs-items">
        <h3 className="cs-band">Items</h3>
        <div className="cs-pad">
          <GearEditor {...{ record, sheet, lib, rules, logXp, setRecord, setBuild }} atTable />
        </div>
      </section>

      <div className="cs-grid cs-grid-2">
        <section className="cs-sec">
          <h3 className="cs-band">Recruitment</h3>
          <p className="cs-pad">
            <strong>{fmt(sheet.recruitment.totalRecruitmentPoints)}</strong> recruitment points, up to{' '}
            <strong>{sheet.recruitment.maxCompanions}</strong> companions for {record.players} player{record.players === 1 ? '' : 's'}.
          </p>
        </section>
        <section className="cs-sec">
          <h3 className="cs-band">Notes</h3>
          <textarea rows={4} value={play.notes} onChange={(e) => setPlay({ notes: e.target.value })} aria-label="Notes" />
        </section>
      </div>

      <Warnings warnings={sheet.warnings.filter((w) => w.code !== 'condition.poisoned')} />
    </div>
  )
}

/** Below the sheet: print it with its cards. */
export function SheetActions({ record, sheet, lib }: Pick<EditorProps, 'record' | 'sheet' | 'lib'>) {
  const showTraits = hasTraitRules(sheet, lib)
  return (
    <div className="sheet-actions">
      <PrintButton
        title={`${record.build.name || 'Ranger'} sheet and cards`}
        style={themeStyle(record.theme)}
        render={() => (
          <>
            <PrintRangerSheet {...{ record, sheet, lib, showTraits }} />
            <CardPages cards={rangerCards(sheet, record.build, printItemTags)} />
          </>
        )}
      />
    </div>
  )
}

function Injuries({ record, lib, setBuild }: Pick<EditorProps, 'record' | 'lib' | 'setBuild'>) {
  const injuries = record.build.injuries
  const entries = [...lib.tables.injuries.all].sort(byName).map((i) => toEntry(i, () => []))
  return (
    <>
      <h4 className="cs-sub">Injuries</h4>
      <ul className="entries cs-rows">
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
