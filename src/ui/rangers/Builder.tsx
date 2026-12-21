import { useMemo, useState } from 'react'
import { hasHook } from '../../content/library.ts'
import { IMPROVABLE_STATS, SKILL_KEYS, SKILL_LABELS, STAT_LABELS } from '../../engine/types.ts'
import { Entry, Picker, Stepper, Toggle } from '../components.tsx'
import { fmt } from '../util.ts'
import {
  abilityTags,
  byName,
  classFeatureIds,
  itemTags,
  limitationTags,
  toEntry,
  toggle,
  traitTags,
  type EditorProps,
} from './shared.ts'

const STEPS = ['Background', 'Stats', 'Skills', 'Abilities', 'Traits', 'Limitations', 'Recruitment', 'Gear'] as const
type Step = (typeof STEPS)[number]

/** The guided creation steps, with the build point tracker always in view. */
export function Builder(props: EditorProps) {
  const [step, setStep] = useState<Step>('Background')
  const i = STEPS.indexOf(step)
  const bp = props.sheet.buildPoints
  return (
    <div className="builder">
      <nav className="steps" aria-label="Creation steps">
        {STEPS.map((s, n) => (
          <button key={s} type="button" aria-pressed={s === step} onClick={() => setStep(s)}>
            <span className="muted">{n + 1}</span> {s}
          </button>
        ))}
      </nav>

      <section className="step">
        <h3>{step}</h3>
        {step === 'Background' && <Background {...props} />}
        {step === 'Stats' && <StatsStep {...props} />}
        {step === 'Skills' && <SkillsStep {...props} />}
        {step === 'Abilities' && <AbilitiesStep {...props} />}
        {step === 'Traits' && <TraitsStep {...props} />}
        {step === 'Limitations' && <LimitationsStep {...props} />}
        {step === 'Recruitment' && <RecruitmentStep {...props} />}
        {step === 'Gear' && <GearStep {...props} />}
      </section>

      <div className="bp-bar" role="status">
        <button type="button" disabled={i === 0} onClick={() => setStep(STEPS[i - 1])} aria-label="Previous step">
          ‹
        </button>
        <div className={bp.remaining < 0 ? 'bp over' : bp.remaining === 0 ? 'bp done' : 'bp'}>
          <strong>{fmt(bp.remaining)}</strong> of {fmt(bp.budget)} build points left
          <div className="muted bp-detail">
            stats {fmt(bp.stats)} · skills {fmt(bp.skills)} · abilities {fmt(bp.abilities)} · traits {fmt(bp.traits)} · RP{' '}
            {fmt(bp.recruitment)}
            {bp.limitationRefund ? ` · refund +${fmt(bp.limitationRefund)}` : ''}
          </div>
        </div>
        <button type="button" disabled={i === STEPS.length - 1} onClick={() => setStep(STEPS[i + 1])} aria-label="Next step">
          ›
        </button>
      </div>
    </div>
  )
}

function Background({ record, sheet, lib, rules, setRecord, setBuild }: EditorProps) {
  const b = record.build
  const classes = [...lib.tables.classes.all].sort(byName)
  const cls = b.classId ? lib.tables.classes.byId.get(b.classId) : undefined
  return (
    <div className="stack">
      <label>
        Name
        <input value={b.name} onChange={(e) => setBuild((x) => ({ ...x, name: e.target.value }))} />
      </label>
      <label>
        Class
        <select value={b.classId ?? ''} onChange={(e) => setBuild((x) => ({ ...x, classId: e.target.value || undefined }))}>
          <option value="">No class (standard ranger)</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {cls ? (
        <div className="card">
          <p className="muted">{cls.description}</p>
          <p>
            <strong>{fmt(cls.buildPoints)}</strong> build points ·{' '}
            {(['move', 'fight', 'shoot', 'armour', 'will', 'health'] as const).map((s) => `${STAT_LABELS[s]} ${cls.stats[s]}`).join(', ')}
          </p>
          {sheet.classAbilities.length > 0 && <p className="muted">Innate: {sheet.classAbilities.map((a) => a.name).join(', ')}</p>}
        </div>
      ) : (
        <p className="muted">
          A standard ranger has {fmt(rules.creation.buildPoints)} build points.
        </p>
      )}
      <Stepper
        label="Starting level"
        value={b.startingLevel}
        onChange={(v) => setBuild((x) => ({ ...x, startingLevel: v }))}
        hint="(for rangers joining a campaign in progress)"
      />
      <Stepper
        label="Players in the party"
        value={record.players}
        min={1}
        onChange={(v) => setRecord((r) => ({ ...r, players: v }))}
        hint="(sets recruitment points)"
      />
    </div>
  )
}

function StatsStep({ record, sheet, rules, setBuild }: EditorProps) {
  const c = rules.creation
  const spent = sheet.buildPoints.stats
  return (
    <div className="stack">
      <p className="muted">
        Up to {fmt(c.maxStatBuildPoints)} build points, at most {fmt(c.maxBuildPointsPerStat)} per stat. {fmt(spent)} spent.
      </p>
      {IMPROVABLE_STATS.map((s) => {
        const v = record.build.statBuildPoints[s] ?? 0
        return (
          <Stepper
            key={s}
            label={STAT_LABELS[s]}
            hint={`→ ${sheet.baseStats[s]}`}
            value={v}
            max={c.maxBuildPointsPerStat}
            onChange={(n) => setBuild((b) => ({ ...b, statBuildPoints: { ...b.statBuildPoints, [s]: n } }))}
          />
        )
      })}
      <p className="muted">Armour comes from gear only.</p>
    </div>
  )
}

function SkillsStep({ record, sheet, lib, rules, setBuild }: EditorProps) {
  const per = rules.creation.skillPointsPerBuildPoint
  const total = SKILL_KEYS.reduce((s, k) => s + (record.build.skillPoints[k] ?? 0), 0)
  const cls = record.build.classId ? lib.tables.classes.byId.get(record.build.classId) : undefined
  return (
    <div className="stack">
      <p className="muted">
        Each build point gives {fmt(per)} skill points, spread over {fmt(per)} different skills. {total} points spent (
        {fmt(total / per)} BP).
      </p>
      <div className="grid-skills">
        {SKILL_KEYS.map((k) => {
          const mod = cls?.skills[k] ?? 0
          return (
            <Stepper
              key={k}
              label={SKILL_LABELS[k]}
              hint={`${mod ? `class ${mod > 0 ? '+' : ''}${mod}, ` : ''}total ${sheet.skills[k] >= 0 ? '+' : ''}${sheet.skills[k]}`}
              value={record.build.skillPoints[k] ?? 0}
              onChange={(n) => setBuild((b) => ({ ...b, skillPoints: { ...b.skillPoints, [k]: n } }))}
            />
          )
        })}
      </div>
    </div>
  )
}

function AbilitiesStep({ record, sheet, lib, rules, setBuild }: EditorProps) {
  const [showAll, setShowAll] = useState(false)
  const rareTraits = sheet.traits.some((t) => hasHook(t, 'rareHeroicAbility') || hasHook(t, 'rareSpell'))
  const entries = lib.tables.abilities.all
    .filter((a) => showAll || rareTraits || (!a.classOnly && !a.rare) || record.build.abilityIds.includes(a.id))
    .sort((a, b) => Number(a.isSpell) - Number(b.isSpell) || byName(a, b))
    .map((a) => toEntry(a, abilityTags))
  const c = rules.creation
  return (
    <div className="stack">
      <p className="muted">
        {fmt(c.heroicCost)} build point each, up to {fmt(c.maxHeroicBuildPoints)} build points. {record.build.abilityIds.length} picked.
      </p>
      {sheet.classAbilities.length > 0 && (
        <div className="card">
          <strong>From your class</strong>
          <ul className="entries">
            {sheet.classAbilities.map((a) => (
              <Entry key={a.name} name={a.name} description={a.description} />
            ))}
          </ul>
        </div>
      )}
      <Toggle label="Show class-only and rare entries" checked={showAll || rareTraits} onChange={setShowAll} />
      <Picker
        entries={entries}
        selected={record.build.abilityIds}
        onToggle={(id) => setBuild((b) => ({ ...b, abilityIds: toggle(b.abilityIds, id) }))}
        placeholder="Search heroic abilities and spells"
      />
    </div>
  )
}

function TraitsStep({ record, sheet, lib, rules, setBuild }: EditorProps) {
  const [showClass, setShowClass] = useState(false)
  const classIds = useMemo(() => classFeatureIds(lib), [lib])
  const own = new Set(sheet.classTraitIds)
  const entries = lib.tables.traits.all
    .filter((t) => !own.has(t.id) && (showClass || !classIds.has(t.id) || record.build.traitIds.includes(t.id)))
    .sort(byName)
    .map((t) => toEntry(t, traitTags))
  const classTraits = sheet.traits.filter((t) => own.has(t.id))
  const items = sheet.items
  const b = record.build
  const has = (hook: Parameters<typeof hasHook>[1]) => sheet.traits.some((t) => hasHook(t, hook))
  return (
    <div className="stack">
      <p className="muted">
        Up to {fmt(rules.creation.maxTraitBuildPoints)} build points. {fmt(sheet.buildPoints.traits)} spent.
      </p>
      {classTraits.length > 0 && (
        <div className="card">
          <strong>From your class</strong>
          <ul className="entries">
            {classTraits.map((t) => (
              <Entry key={t.id} name={t.name} description={t.description} />
            ))}
          </ul>
        </div>
      )}
      {has('favouredWeapon') && (
        <label>
          Favoured weapon
          <select value={b.favouredWeaponId ?? ''} onChange={(e) => setBuild((x) => ({ ...x, favouredWeaponId: e.target.value || undefined }))}>
            <option value="">Pick from your gear</option>
            {dedupe(items).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {has('favouredMagicalEquipment') && (
        <label>
          Favoured magical equipment
          <select value={b.favouredEquipmentId ?? ''} onChange={(e) => setBuild((x) => ({ ...x, favouredEquipmentId: e.target.value || undefined }))}>
            <option value="">Pick from your gear</option>
            {dedupe(items)
              .filter((i) => i.kind === 'magicalEquipment')
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <Toggle label="Show other classes' traits" checked={showClass} onChange={setShowClass} />
      <Picker
        entries={entries}
        selected={b.traitIds}
        onToggle={(id) => setBuild((x) => ({ ...x, traitIds: toggle(x.traitIds, id) }))}
        placeholder="Search traits"
      />
    </div>
  )
}

function LimitationsStep({ record, sheet, lib, rules, setBuild }: EditorProps) {
  const c = rules.creation
  const entries = lib.tables.limitations.all
    .filter((l) => l.severity !== 'class')
    .sort((a, b) => a.severity.localeCompare(b.severity) || byName(a, b))
    .map((l) => toEntry(l, limitationTags))
  const classLims = sheet.limitations.filter((l) => l.severity === 'class')
  return (
    <div className="stack">
      <p className="muted">
        Optional. Up to {c.maxMajorLimitations} major and {c.maxLimitations} in total; each refunds build points (major +
        {fmt(c.limitationRefund.major)}, minor +{fmt(c.limitationRefund.minor)}).
      </p>
      {classLims.length > 0 && (
        <div className="card">
          <strong>From your class</strong>
          <ul className="entries">
            {classLims.map((l) => (
              <Entry key={l.id} name={l.name} description={l.description} />
            ))}
          </ul>
        </div>
      )}
      <Picker
        entries={entries}
        selected={record.build.limitationIds}
        onToggle={(id) => setBuild((b) => ({ ...b, limitationIds: toggle(b.limitationIds, id) }))}
        placeholder="Search limitations"
      />
    </div>
  )
}

function RecruitmentStep({ record, sheet, rules, setBuild, setRecord }: EditorProps) {
  const c = rules.creation
  const r = sheet.recruitment
  return (
    <div className="stack">
      <p className="muted">
        Each build point adds {fmt(c.recruitmentPointsPerBuildPoint)} recruitment points before the party-size adjustment, up to{' '}
        {fmt(c.maxRecruitmentBuildPoints)} build points.
      </p>
      <Stepper
        label="Build points into recruitment"
        value={record.build.recruitmentBuildPoints}
        max={c.maxRecruitmentBuildPoints}
        onChange={(v) => setBuild((b) => ({ ...b, recruitmentBuildPoints: v }))}
      />
      <Stepper label="Players in the party" value={record.players} min={1} onChange={(v) => setRecord((x) => ({ ...x, players: v }))} />
      <div className="summary">
        <div>
          <span className="big">{fmt(r.totalRecruitmentPoints)}</span> recruitment points
        </div>
        <div>
          <span className="big">{r.maxCompanions}</span> companions at most
        </div>
      </div>
      <p className="muted">
        Base {fmt(sheet.baseRecruitmentPoints)}, Leadership {sheet.skills.leadership >= 0 ? '+' : ''}
        {sheet.skills.leadership}. Recruit companions on the Companions tab.
      </p>
    </div>
  )
}

function GearStep({ record, sheet, lib, setBuild }: EditorProps) {
  const b = record.build
  const entries = [...lib.tables.items.all].sort((x, y) => x.kind.localeCompare(y.kind) || byName(x, y)).map((i) => toEntry(i, itemTags))
  const s = sheet.slots
  const move = (n: number, d: number) =>
    setBuild((x) => {
      const items = [...x.items]
      const m = n + d
      if (m < 0 || m >= items.length) return x
      ;[items[n], items[m]] = [items[m], items[n]]
      return { ...x, items }
    })
  const hasBelt = sheet.items.some((i) => hasHook(i, 'throwingKnifeBelt'))
  const hasBag = sheet.items.some((i) => hasHook(i, 'scrollBag'))
  return (
    <div className="stack">
      <p className={s.used > s.open ? 'over' : 'muted'}>
        {s.used} of {s.open} item slots used.
      </p>
      <ol className="slots">
        {b.items.map((id, n) => {
          const item = lib.tables.items.byId.get(id)
          return (
            <li key={`${id}-${n}`} className={n >= s.open ? 'over' : undefined}>
              <span className="slot-name">{item?.name ?? 'Unknown item'}</span>
              <span className="actions">
                <button type="button" aria-label="Move up" disabled={n === 0} onClick={() => move(n, -1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" disabled={n === b.items.length - 1} onClick={() => move(n, 1)}>
                  ↓
                </button>
                <button
                  type="button"
                  className="danger"
                  aria-label="Remove"
                  onClick={() => setBuild((x) => ({ ...x, items: x.items.filter((_, k) => k !== n) }))}
                >
                  ×
                </button>
              </span>
            </li>
          )
        })}
        {b.items.length === 0 && <li className="muted">No gear yet. Add items below.</li>}
      </ol>
      {hasBelt && <Stepper label="Knives in the belt" value={b.knivesInBelt} onChange={(v) => setBuild((x) => ({ ...x, knivesInBelt: v }))} />}
      {hasBag && <Stepper label="Scrolls in the bag" value={b.scrollsInBag} onChange={(v) => setBuild((x) => ({ ...x, scrollsInBag: v }))} />}
      <Picker
        entries={entries}
        selected={b.items}
        addOnly
        onToggle={(id) => setBuild((x) => ({ ...x, items: [...x.items, id] }))}
        placeholder="Search items to add"
      />
    </div>
  )
}

function dedupe<T extends { id: string }>(xs: T[]): T[] {
  return [...new Map(xs.map((x) => [x.id, x])).values()]
}
