import { useState } from 'react'
import type { EnemyPortraits } from '../storage/table.ts'
import { Portrait } from './Portrait.tsx'
import { byName } from './rangers/shared.ts'
import type { LibraryState } from './useLibrary.ts'

/** Give enemy types a picture; the Scenario tab shows it next to the enemy. Shared with a linked party, otherwise only on this device. */
export function EnemyPortraitsView({
  state,
  portraits,
  setPortraits,
}: {
  state: LibraryState
  portraits: EnemyPortraits
  setPortraits: (f: (p: EnemyPortraits) => EnemyPortraits) => void
}) {
  const [query, setQuery] = useState('')
  const [withPictureOnly, setWithPictureOnly] = useState(false)
  const q = query.trim().toLowerCase()
  const enemies = [...state.library.tables.enemies.all]
    .sort(byName)
    .filter((e) => (!q || e.name.toLowerCase().includes(q)) && (!withPictureOnly || portraits[e.nameHash]))
  const count = Object.keys(portraits).length
  return (
    <div className="stack">
      <h2>Enemy portraits</h2>
      <p className="lede">
        Tap an enemy to give it a picture. It shows next to the enemy in the Scenario tab. {state.linked ? 'Every player in your linked party sees it.' : 'Pictures stay on this device.'}
      </p>
      <input type="search" placeholder="Search enemies" aria-label="Search enemies" value={query} onChange={(e) => setQuery(e.target.value)} />
      {count > 0 && (
        <label className="toggle">
          <input type="checkbox" checked={withPictureOnly} onChange={(e) => setWithPictureOnly(e.target.checked)} />
          Only enemies with a picture ({count})
        </label>
      )}
      {state.library.tables.enemies.all.length === 0 && <p className="muted">No enemies yet. Import your content in the Library first.</p>}
      <ul className="enemy-portraits">
        {enemies.map((e) => (
          <li key={e.id}>
            <Portrait
              src={portraits[e.nameHash]}
              name={e.name}
              size={56}
              onChange={(src) =>
                setPortraits((p) => {
                  const next = { ...p }
                  if (src) next[e.nameHash] = src
                  else delete next[e.nameHash]
                  return next
                })
              }
            />
            <span>{e.name}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
