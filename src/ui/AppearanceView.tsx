import { BACKGROUNDS, MODES, setAppearance, useAppearance } from './appearance.ts'

/** Light or dark, and the colour of the page. */
export function AppearanceView() {
  const { mode, background } = useAppearance()
  return (
    <>
      <h2>Appearance</h2>
      <p className="lede">These choices apply to this device only.</p>
      <div className="stack">
        <fieldset className="plain">
          <legend>Theme</legend>
          <div className="actions wrap">
            {MODES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={id === mode} onClick={() => setAppearance({ mode: id })}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="plain">
          <legend>Background</legend>
          <div className="swatches">
            {BACKGROUNDS.map(([id, label]) => (
              <button key={id} type="button" className="swatch" aria-pressed={id === background} onClick={() => setAppearance({ background: id })}>
                <span className="swatch-page" data-background={id} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <p className="muted">
          A ranger with its own colour scheme keeps that scheme's background on its sheet. Rangers in the Forest scheme
          use the background you pick here.
        </p>
      </div>
    </>
  )
}
