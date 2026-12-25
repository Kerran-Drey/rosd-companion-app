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
