import { THEMES, themeById } from '../themes.ts'

/** Swatches for the colour scheme of a sheet, or of a scenario in the log. */
export function ThemePicker({ value, onChange, legend = 'Colour scheme' }: { value: string | undefined; onChange: (id: string) => void; legend?: string }) {
  const current = themeById(value).id
  return (
    <fieldset className="plain">
      <legend>{legend}</legend>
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
