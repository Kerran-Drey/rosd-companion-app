import { useId, useState, type ReactNode } from 'react'
import type { Warning } from '../engine/types.ts'

/** A number with large minus and plus buttons, easy to hit on a phone. */
export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  hint,
}: {
  label: ReactNode
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  hint?: ReactNode
}) {
  const clamp = (v: number) => Math.max(min, max === undefined ? v : Math.min(max, v))
  return (
    <div className="stepper">
      <span className="stepper-label">
        {label}
        {hint !== undefined && <span className="muted"> {hint}</span>}
      </span>
      <span className="stepper-controls">
        <button type="button" aria-label="Decrease" disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button
          type="button"
          aria-label="Increase"
          disabled={max !== undefined && value >= max}
          onClick={() => onChange(clamp(value + step))}
        >
          +
        </button>
      </span>
    </div>
  )
}

export function Warnings({ warnings, title = 'Things to check' }: { warnings: Warning[]; title?: string }) {
  if (warnings.length === 0) return null
  return (
    <details className="warnings">
      <summary>
        {title} ({warnings.length})
      </summary>
      <ul>
        {warnings.map((w, i) => (
          <li key={i}>{w.message}</li>
        ))}
      </ul>
    </details>
  )
}

export interface PickerEntry {
  id: string
  name: string
  description?: string
  /** Short labels such as "spell" or "0.5 BP". */
  tags?: string[]
}

/**
 * A searchable list of content entries. Selected entries show a check;
 * tapping toggles (or adds, when `multiple` allows repeats).
 */
export function Picker({
  entries,
  selected,
  onToggle,
  placeholder = 'Search',
  emptyText = 'Nothing to pick from. Import your content in the Content tab.',
  addOnly = false,
}: {
  entries: PickerEntry[]
  selected: string[]
  onToggle: (id: string) => void
  placeholder?: string
  emptyText?: string
  /** Every tap adds the entry again (for items). */
  addOnly?: boolean
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string>()
  const q = query.trim().toLowerCase()
  const shown = q ? entries.filter((e) => e.name.toLowerCase().includes(q) || e.tags?.some((t) => t.toLowerCase().includes(q))) : entries
  if (entries.length === 0) return <p className="muted">{emptyText}</p>
  return (
    <div className="picker">
      <input type="search" placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul>
        {shown.map((e) => {
          const count = selected.filter((s) => s === e.id).length
          return (
            <li key={e.id} className={count ? 'picked' : undefined}>
              <button type="button" className="pick" aria-pressed={!addOnly && count > 0} onClick={() => onToggle(e.id)}>
                <span className="pick-mark" aria-hidden>
                  {addOnly ? '+' : count ? '✓' : ''}
                </span>
                <span className="pick-name">
                  {e.name}
                  {addOnly && count > 0 && <span className="muted"> ×{count}</span>}
                </span>
                {e.tags?.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </button>
              {e.description && (
                <button
                  type="button"
                  className="info"
                  aria-label={`About ${e.name}`}
                  aria-expanded={open === e.id}
                  onClick={() => setOpen(open === e.id ? undefined : e.id)}
                >
                  i
                </button>
              )}
              {open === e.id && <p className="pick-desc">{e.description}</p>}
            </li>
          )
        })}
        {shown.length === 0 && <li className="muted">No matches.</li>}
      </ul>
    </div>
  )
}

/** A name with an expandable description. */
export function Entry({
  name,
  description,
  tags,
  lead,
  children,
}: {
  name: string
  description?: string
  tags?: string[]
  /** Shown before the name, such as a checkbox. */
  lead?: ReactNode
  children?: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <li className="entry">
      <div className="entry-head">
        {lead}
        <button type="button" className="entry-name" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} disabled={!description}>
          {name}
        </button>
        {tags?.map((t) => (
          <span key={t} className="tag">
            {t}
          </span>
        ))}
        {children}
      </div>
      {open && description && (
        <p id={id} className="muted entry-desc">
          {description}
        </p>
      )}
    </li>
  )
}

export function Toggle({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/** A delete button that asks for a second tap instead of a browser dialog. */
export function ConfirmButton({ children, confirmText = 'Tap again to confirm', onConfirm }: { children: ReactNode; confirmText?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className="danger"
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirmText : children}
    </button>
  )
}
