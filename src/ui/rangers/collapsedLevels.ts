import { useState } from 'react'

/** Which level sections the player collapsed, per ranger. Kept on this device only: it is not part of the ranger. */
const keyFor = (rangerId: string) => `rosd-collapsed-levels:${rangerId}`

function read(rangerId: string): number[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyFor(rangerId)) ?? '[]')
    return Array.isArray(stored) ? stored.filter((l) => typeof l === 'number') : []
  } catch {
    // Blocked or unreadable: every level starts open.
    return []
  }
}

export function useCollapsedLevels(rangerId: string) {
  const [collapsed, setCollapsed] = useState(() => read(rangerId))
  const toggleLevel = (level: number) => {
    const next = collapsed.includes(level) ? collapsed.filter((l) => l !== level) : [...collapsed, level]
    setCollapsed(next)
    try {
      if (next.length) localStorage.setItem(keyFor(rangerId), JSON.stringify(next))
      else localStorage.removeItem(keyFor(rangerId))
    } catch {
      // Blocked: the choice lasts until the tab closes.
    }
  }
  return [collapsed, toggleLevel] as const
}
