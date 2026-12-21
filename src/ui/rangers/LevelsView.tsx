import { useMemo, useState } from 'react'
import { levelOptions, type LevelChoice } from '../../engine/ranger.ts'
import { IMPROVABLE_STATS, SKILL_KEYS, SKILL_LABELS, STAT_LABELS, type ImprovableStat } from '../../engine/types.ts'
import { maxLevel } from '../../engine/xp.ts'
import { Stepper, Warnings } from '../components.tsx'
import { byName, classFeatureIds, type EditorProps } from './shared.ts'

const KIND_LABELS: Record<LevelChoice['kind'], string> = {
  skills: 'Skill points',
  stats: 'Stat increase',
  recruitment: 'Recruitment points',
  heroic: 'Heroic ability or spell',
  trait: 'New trait',
  buyOffLimitation: 'Buy off a limitation',
  none: 'Not chosen yet',
}

function blankChoice(kind: LevelChoice['kind']): LevelChoice {
  switch (kind) {
    case 'skills':
      return { kind, skills: {} }
    case 'stats':
      return { kind, stat: 'fight' }
    case 'heroic':
      return { kind, abilityId: '' }
    case 'trait':
      return { kind, traitId: '' }
    case 'buyOffLimitation':
      return { kind, limitationId: '' }
    default:
      return { kind } as LevelChoice
  }
}

/** XP and the level-up log. */
export function LevelsView(props: EditorProps) {
  const { record, sheet, rules, setRecord, setBuild } = props
  const [gain, setGain] = useState('')
  const top = Math.min(maxLevel(rules), Math.max(sheet.level, record.build.levels.length))
  const levels = Array.from({ length: top }, (_, i) => i + 1)
  const setChoice = (l: number, c: LevelChoice) =>
    setBuild((b) => {
      const next = [...b.levels]
      while (next.length < l) next.push({ kind: 'none' })
      next[l - 1] = c
      return { ...b, levels: next }
    })
  const levelWarnings = sheet.warnings.filter((w) => w.code.startsWith('level.') || w.code === 'stats.cap')

  return (
    <div className="stack">
      <div className="card">
        <label>
          Campaign XP earned by this ranger
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={record.campaignXp}
            onChange={(e) => setRecord((r) => ({ ...r, campaignXp: Math.max(0, Number(e.target.value) || 0) }))}
          />
        </label>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            const n = Number(gain)
            if (n) setRecord((r) => ({ ...r, campaignXp: Math.max(0, r.campaignXp + n) }))
            setGain('')
          }}
        >
          <input type="number" inputMode="numeric" placeholder="XP from a scenario" value={gain} onChange={(e) => setGain(e.target.value)} aria-label="XP to add" />
          <button type="submit">Add XP</button>
        </form>
        <p className="muted">
          Level {sheet.level}, {sheet.xp.xp} XP in total
          {record.build.startingLevel ? ` (including level ${record.build.startingLevel} at the start)` : ''}
          {sheet.xp.toNextLevel !== undefined ? `, ${sheet.xp.toNextLevel} XP to the next level.` : '.'}
        </p>
      </div>

      {levels.length === 0 && <p className="muted">No levels yet. Choices appear here as the ranger gains levels.</p>}
      <ol className="levels">
        {levels.map((l) => (
          <LevelRow key={l} level={l} reached={l <= sheet.level} choice={record.build.levels[l - 1]} onChange={(c) => setChoice(l, c)} {...props} />
        ))}
      </ol>
      <Warnings warnings={levelWarnings} title="Levelling notes" />
    </div>
  )
}

function LevelRow({
  level,
  reached,
  choice,
  onChange,
  sheet,
  lib,
  rules,
}: EditorProps & { level: number; reached: boolean; choice: LevelChoice | undefined; onChange: (c: LevelChoice) => void }) {
  const { bonus, kinds } = levelOptions(level, rules)
  const c = choice ?? { kind: 'none' }
  const classIds = useMemo(() => classFeatureIds(lib), [lib])
  const lv = rules.levelling
  const taken = new Set(sheet.abilities.map((a) => a.id))
  const ownTraits = new Set(sheet.traits.map((t) => t.id))
  return (
    <li className={reached ? 'level' : 'level ahead'}>
      <div className="level-head">
        <strong>Level {level}</strong>
        <span className="tag">{KIND_LABELS[bonus]}</span>
        {!reached && <span className="muted">not reached</span>}
      </div>
      <select aria-label={`Level ${level} choice`} value={c.kind} onChange={(e) => onChange(blankChoice(e.target.value as LevelChoice['kind']))}>
        <option value="none">Choose…</option>
        {kinds.map((k) => (
          <option key={k} value={k}>
            {KIND_LABELS[k]}
          </option>
        ))}
      </select>

      {c.kind === 'skills' && (
        <div className="grid-skills">
          <p className="muted">
            Up to +{lv.skillPointsPerLevel} in total, at most +{lv.maxSkillIncreasePerLevel} per skill.
          </p>
          {SKILL_KEYS.map((k) => (
            <Stepper
              key={k}
              label={SKILL_LABELS[k]}
              value={c.skills[k] ?? 0}
              max={lv.maxSkillIncreasePerLevel}
              onChange={(v) => onChange({ kind: 'skills', skills: { ...c.skills, [k]: v } })}
            />
          ))}
        </div>
      )}
      {c.kind === 'stats' && (
        <select aria-label="Stat" value={c.stat} onChange={(e) => onChange({ kind: 'stats', stat: e.target.value as ImprovableStat })}>
          {IMPROVABLE_STATS.map((s) => (
            <option key={s} value={s}>
              {STAT_LABELS[s]}
              {lv.statCaps[s] !== undefined ? ` (cap ${lv.statCaps[s]})` : ''}
            </option>
          ))}
        </select>
      )}
      {c.kind === 'recruitment' && <p className="muted">+{lv.recruitmentPointsPerLevel} base recruitment points.</p>}
      {c.kind === 'heroic' && (
        <select aria-label="Ability" value={c.abilityId} onChange={(e) => onChange({ kind: 'heroic', abilityId: e.target.value })}>
          <option value="">Pick one…</option>
          {[...lib.tables.abilities.all]
            .filter((a) => a.id === c.abilityId || !taken.has(a.id))
            .sort((a, b) => Number(a.isSpell) - Number(b.isSpell) || byName(a, b))
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.isSpell ? ' (spell)' : ''}
                {a.classOnly ? ' (class only)' : ''}
                {a.rare ? ' (rare)' : ''}
              </option>
            ))}
        </select>
      )}
      {c.kind === 'trait' && (
        <select aria-label="Trait" value={c.traitId} onChange={(e) => onChange({ kind: 'trait', traitId: e.target.value })}>
          <option value="">Pick one…</option>
          {[...lib.tables.traits.all]
            .filter((t) => t.id === c.traitId || (!ownTraits.has(t.id) && !classIds.has(t.id)))
            .sort(byName)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
      )}
      {c.kind === 'buyOffLimitation' && (
        <select aria-label="Limitation" value={c.limitationId} onChange={(e) => onChange({ kind: 'buyOffLimitation', limitationId: e.target.value })}>
          <option value="">Pick one…</option>
          {[...sheet.limitations, ...sheet.boughtOffLimitations.filter((l) => l.id === c.limitationId)].sort(byName).map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.severity})
            </option>
          ))}
        </select>
      )}
    </li>
  )
}
