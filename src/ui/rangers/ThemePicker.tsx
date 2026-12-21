import { THEMES, themeById } from '../themes.ts'

/** Swatches for the ranger's colour scheme. */
export function ThemePicker({ value, onChange }: { value: string | undefined; onChange: (id: string) => void }) {
  const current = themeById(value).id
  return (
    <fieldset className="plain">
      <legend>Colour scheme</legend>
      <div className="swatches">
        {THEMES.map((t) => (
          <button key={t.id} type="button" className="swatch" aria-pressed={t.id === current} onClick={() => onChange(t.id)}>
            <span style={{ background: t.light.accent }} aria-hidden />
            <span>{t.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
