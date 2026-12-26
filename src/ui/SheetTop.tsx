import type { ReactNode } from 'react'

/** The top of a sheet: name, stats and health, with the portrait filling the whole left side when there is one. */
export function SheetTop({ portrait, name, children }: { portrait: string | undefined; name: string; children: ReactNode }) {
  return (
    <div className={portrait ? 'cs-top with-portrait' : 'cs-top'}>
      {portrait && (
        <div className="cs-portrait">
          <img src={portrait} alt={`Portrait of ${name || 'this figure'}`} />
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * A labelled field at the top of a sheet, built like a stat: label above, value below. `cols` counts stat
 * columns, so that the fields line up with the stats under them; a row of fields adds up to six.
 */
export function IdField({ label, cols, name, children }: { label: ReactNode; cols: 1 | 2 | 3; name?: boolean; children: ReactNode }) {
  return (
    <div className={`cs-field cs-cols-${cols}`}>
      <dt>{label}</dt>
      <dd className={name ? 'cs-name' : undefined}>{children}</dd>
    </div>
  )
}
