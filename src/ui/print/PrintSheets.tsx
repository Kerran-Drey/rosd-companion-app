import type { ReactNode } from 'react'
import type { Library } from '../../content/library.ts'
import type { CompanionSheet } from '../../engine/companion.ts'
import { formatWithDamage, type RangerSheet } from '../../engine/ranger.ts'
import { slotLabels } from '../../engine/slots.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, STAT_LABELS } from '../../engine/types.ts'
import type { CompanionRecord, RangerRecord } from '../../storage/rangers.ts'
import { abilityTags, companionSkillGains, printItemTags, listedCompanionSkills, rangerAbilityRows, rewardLabel } from '../rangers/shared.ts'
import { IdField, SheetTop } from '../SheetTop.tsx'
import { fmt } from '../util.ts'
import { Boxes } from './Boxes.tsx'

/** Hunger boxes to tick by hand, beyond the level already reached. */
const HUNGER_BOXES = 5
/** Empty lines to write new injuries on. */
const INJURY_LINES = 3

/** The ranger sheet as it looks on a wide screen, with boxes to tick instead of buttons. */
export function PrintRangerSheet({
  record,
  sheet,
  lib,
  showTraits,
}: {
  record: RangerRecord
  sheet: RangerSheet
  lib: Library
  showTraits: boolean
}) {
  const { stats, baseStats, damage, xp, slots } = sheet
  const { play, build } = record
  const used = new Set(play.usedAbilities)
  const labels = slotLabels(build.items.map((id) => lib.tables.items.byId.get(id)), slots.total)
  return (
    <div className="print-page print-sheet char-sheet">
      <SheetTop portrait={record.portrait} name={build.name}>
        <dl className="cs-id">
          <IdField label="Ranger" cols={3} name>
            {build.name}
          </IdField>
          <IdField label="Level" cols={1}>
            <span className="cs-num">{sheet.level}</span>
          </IdField>
          <IdField label="Class" cols={2}>
            {sheet.className || '–'}
          </IdField>
        </dl>
        <div className="cs-xp">
          <strong>XP</strong>
          <span>
            <span className="cs-num">{xp.xp}</span>
            {xp.toNextLevel !== undefined && ` · ${xp.toNextLevel} to next level`}
          </span>
        </div>
        <StatTable
          cell={(k) => {
            const value = k === 'fight' || k === 'shoot' ? formatWithDamage(stats[k], damage[k]) : fmt(stats[k])
            return { value, base: stats[k] === baseStats[k] ? undefined : fmt(baseStats[k]) }
          }}
        />
        <Health health={stats.health} wounds={play.wounds} />
      </SheetTop>
      <div className="cs-grid">
        <Section title="Heroic Abilities and Spells" wide={!showTraits}>
          <ul className="cs-rows">
            {rangerAbilityRows(sheet).map((a) => (
              <Line key={a.key} name={a.name} tags={a.tags} box marked={used.has(a.key)} />
            ))}
          </ul>
        </Section>
        {showTraits && (
          <Section title="Traits and Limitations">
            <ul className="cs-rows">
              {sheet.traits.map((t) => (
                <Line key={t.id} name={t.name} />
              ))}
              {sheet.limitations.map((l) => (
                <Line key={l.id} name={l.name} tags={[l.severity]} />
              ))}
              {sheet.boughtOffLimitations.map((l) => (
                <Line key={`off-${l.id}`} name={l.name} tags={['bought off']} />
              ))}
            </ul>
          </Section>
        )}
        <Status {...build.conditions} injuries={build.injuries} lib={lib} />
        <Section title="Skills">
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
        </Section>
      </div>
      <Section title="Items">
        <ol className="print-slots">
          {labels.map(({ label }, n) => {
            const item = lib.tables.items.byId.get(build.items[n])
            return (
              <li key={n}>
                <em>{label}</em>
                <span>{item?.name ?? (build.items[n] ? 'Unknown item' : '')}</span>
                {item && <Tags tags={printItemTags(item)} />}
                {item?.maxUses && <Boxes count={item.maxUses} marked={play.usesSpent[n]} />}
              </li>
            )
          })}
        </ol>
        {(build.knivesInBelt > 0 || build.scrollsInBag > 0) && (
          <p className="cs-pad">
            {[
              build.knivesInBelt > 0 && `Knives in the belt: ${build.knivesInBelt}`,
              build.scrollsInBag > 0 && `Scrolls in the bag: ${build.scrollsInBag}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </Section>
      <div className="cs-grid cs-grid-2">
        <Section title="Recruitment">
          <p className="cs-pad">
            <strong>{fmt(sheet.recruitment.totalRecruitmentPoints)}</strong> recruitment points, up to{' '}
            <strong>{sheet.recruitment.maxCompanions}</strong> companions for {record.players} player{record.players === 1 ? '' : 's'}.
          </p>
        </Section>
        <Section title="Notes">
          <p className="cs-pad print-notes">{play.notes}</p>
        </Section>
      </div>
    </div>
  )
}

/** One companion's sheet, laid out like the ranger's. */
export function PrintCompanionSheet({
  companion: c,
  sheet: cs,
  ranger,
  lib,
  showTraits,
}: {
  companion: CompanionRecord
  sheet: CompanionSheet
  /** The ranger's name. */
  ranger: string
  lib: Library
  showTraits: boolean
}) {
  const used = new Set(c.usedAbilities)
  const skills = listedCompanionSkills(cs)
  const gains = companionSkillGains(cs)
  return (
    <div className="print-page print-sheet char-sheet">
      <SheetTop portrait={c.portrait} name={c.name || cs.companion?.name || ''}>
        <dl className="cs-id">
          <IdField label="Name" cols={2} name>
            {c.name || cs.companion?.name}
          </IdField>
          <IdField label="Ranger" cols={2}>
            {ranger || '–'}
          </IdField>
          <IdField label="Type" cols={2}>
            {cs.companion?.name ?? 'Unknown'}
          </IdField>
        </dl>
        <StatTable
          cell={(k) => {
            const v = cs.stats[k]
            const listed = cs.companion?.stats[k]
            return {
              value: v === null || v === undefined ? '–' : fmt(v),
              base: v === listed || listed === null || listed === undefined ? undefined : fmt(listed),
            }
          }}
        />
        {typeof cs.stats.health === 'number' && <Health health={cs.stats.health} wounds={c.wounds} />}
      </SheetTop>
      <div className="cs-grid">
        {showTraits && (
          <Section title="Traits">
            <ul className="cs-rows">
              {cs.traits.map((t, n) => (
                <Line key={n} name={t.trait?.name ?? t.name} />
              ))}
            </ul>
          </Section>
        )}
        <Section title="Heroic Abilities and Spells" wide={!showTraits}>
          {cs.spellNotes.length > 0 && <p className="cs-pad">{cs.spellNotes.join(', ')}</p>}
          <ul className="cs-rows">
            {cs.abilities.map((a) => (
              <Line key={a.key} name={a.name} tags={a.ability && abilityTags(a.ability).slice(0, 1)} box marked={used.has(a.key)} />
            ))}
          </ul>
        </Section>
        <Status {...c} lib={lib} />
        <Section title="Skills">
          <div className="cs-pad">
            <p>{skills.join(', ') || 'None listed.'}</p>
            {gains.length > 0 && (
              <p>
                <strong>Now:</strong> {gains.join(', ')}
              </p>
            )}
          </div>
        </Section>
      </div>
      <Section title="Gear">
        <ul className="cs-rows">
          {cs.gear.map((g, n) => {
            const item = g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined
            return (
              <li key={n}>
                <span>{item?.name ?? g.name}</span>
                {item && <Tags tags={printItemTags(item)} />}
                {item?.maxUses && <Boxes count={item.maxUses} marked={c.usesSpent[n]} />}
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title={`Progression · ${c.progressionPoints} points`}>
        <ul className="print-progression">
          {cs.progression.steps.map(({ row, reached, choice }) => (
            <li key={row.points}>
              <Boxes count={1} marked={reached ? 1 : 0} />
              <strong>{row.points}</strong>
              <span>
                {rewardLabel(row)}
                {reached && choice && `: ${choiceLabel(choice, lib)}`}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

/** A picked reward: a stat, a skill or an ability. */
function choiceLabel(choice: string, lib: Library): string {
  const labels: Record<string, string> = { ...STAT_LABELS, ...SKILL_LABELS }
  return labels[choice] ?? lib.tables.abilities.byId.get(choice)?.name ?? 'Unknown'
}

function StatTable({ cell }: { cell: (k: (typeof STAT_KEYS)[number]) => { value: string; base?: string } }) {
  return (
    <table className="cs-stats">
      <thead>
        <tr>
          {STAT_KEYS.map((k) => (
            <th key={k}>{STAT_LABELS[k]}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {STAT_KEYS.map((k) => {
            const { value, base } = cell(k)
            return (
              <td key={k} className={base === undefined ? undefined : 'changed'}>
                <span className="stat-value">{value}</span>
                {base !== undefined && <span className="muted stat-base">base {base}</span>}
              </td>
            )
          })}
        </tr>
      </tbody>
    </table>
  )
}

function Health({ health, wounds }: { health: number; wounds: number }) {
  return (
    <div className="cs-health">
      <strong>Health lost</strong>
      <Boxes count={health} marked={wounds} />
    </div>
  )
}

function Status({
  poisoned,
  diseased,
  badlyWounded,
  hunger,
  injuries,
  lib,
}: {
  poisoned: boolean
  diseased: boolean
  badlyWounded: boolean
  hunger: number
  injuries: string[]
  lib: Library
}) {
  return (
    <Section title="Status">
      <ul className="cs-rows">
        <Line name="Poisoned" box marked={poisoned} />
        <Line name="Diseased" box marked={diseased} />
        <Line name="Badly wounded" box marked={badlyWounded} />
        <li>
          <span>Hunger</span>
          <Boxes count={Math.max(HUNGER_BOXES, hunger)} marked={hunger} />
        </li>
      </ul>
      <h4 className="cs-sub">Injuries</h4>
      <ul className="cs-rows">
        {injuries.map((id, n) => (
          <Line key={n} name={lib.tables.injuries.byId.get(id)?.name ?? 'Unknown injury'} />
        ))}
        {Array.from({ length: INJURY_LINES }, (_, n) => (
          <li key={`blank-${n}`} />
        ))}
      </ul>
    </Section>
  )
}

function Section({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={wide ? 'cs-sec cs-wide' : 'cs-sec'}>
      <h3 className="cs-band">{title}</h3>
      {children}
    </section>
  )
}

function Line({ name, tags, box, marked }: { name: string; tags?: string[]; box?: boolean; marked?: boolean }) {
  return (
    <li>
      {box && <Boxes count={1} marked={marked ? 1 : 0} />}
      <span>{name}</span>
      {tags && <Tags tags={tags} />}
    </li>
  )
}

function Tags({ tags }: { tags: string[] }) {
  return tags.map((t) => (
    <span key={t} className="tag">
      {t}
    </span>
  ))
}
