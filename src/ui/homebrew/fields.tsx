import type { ReactNode } from 'react'
import { STAT_KEYS, STAT_LABELS, type StatKey } from '../../engine/types.ts'

export function TextField({ label, value, onChange, required, multiline }: { label: string; value: string | undefined; onChange: (v: string) => void; required?: boolean; multiline?: boolean }) {
  return (
    <label>
      {label}
      {multiline ? (
        <textarea rows={4} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input required={required} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}

/** A number field; empty means undefined (or null where a stat can be "–"). */
export function NumField({
  label,
  value,
  onChange,
  step = 1,
  hint,
}: {
  label: ReactNode
  value: number | null | undefined
  onChange: (v: number | undefined) => void
  step?: number
  hint?: string
}) {
  return (
    <label className="num-field">
      <span>
        {label}
        {hint && <span className="muted"> {hint}</span>}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      />
    </label>
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}

type StatLine = Record<StatKey, number | null>

/** Six stat fields; with `nullable`, an empty field is shown as "–" in play. */
export function StatFields({ stats, onChange, nullable }: { stats: StatLine | Record<StatKey, number>; onChange: (s: StatLine) => void; nullable?: boolean }) {
  return (
    <div className="stat-fields">
      {STAT_KEYS.map((k) => (
        <NumField
          key={k}
          label={STAT_LABELS[k]}
          value={stats[k]}
          onChange={(v) => onChange({ ...(stats as StatLine), [k]: v === undefined ? (nullable ? null : 0) : v })}
        />
      ))}
    </div>
  )
}
