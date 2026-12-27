import { useSyncExternalStore } from 'react'

/**
 * How the app looks on this device: light or dark, and the colour of the page.
 * Both end up as attributes on <html>; index.css holds the colours. index.html
 * sets the same attributes before the first paint, so the page does not flash:
 * keep the two in step.
 */

export type Mode = 'device' | 'light' | 'dark'
export const MODES: [Mode, string][] = [
  ['device', 'Same as device'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

export type Background = 'parchment' | 'stone' | 'moss' | 'mist' | 'heather'
export const BACKGROUNDS: [Background, string][] = [
  ['parchment', 'Parchment'],
  ['stone', 'Stone'],
  ['moss', 'Moss'],
  ['mist', 'Mist'],
  ['heather', 'Heather'],
]

export interface Appearance {
  mode: Mode
  background: Background
}

const MODE_KEY = 'rosd-mode'
const BACKGROUND_KEY = 'rosd-background'

/** The stored choice, or the first option when there is none or storage is blocked. */
function read<T extends string>(key: string, options: [T, string][]): T {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(key)
  } catch {
    // Blocked: the defaults apply.
  }
  return options.find(([id]) => id === stored)?.[0] ?? options[0][0]
}

let current: Appearance | undefined
const listeners = new Set<() => void>()

export function getAppearance(): Appearance {
  current ??= { mode: read(MODE_KEY, MODES), background: read(BACKGROUND_KEY, BACKGROUNDS) }
  return current
}

function apply() {
  const { mode, background } = getAppearance()
  const dark = mode === 'dark' || (mode === 'device' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.mode = dark ? 'dark' : 'light'
  document.documentElement.dataset.background = background
}

export function setAppearance(change: Partial<Appearance>): void {
  current = { ...getAppearance(), ...change }
  try {
    localStorage.setItem(MODE_KEY, current.mode)
    localStorage.setItem(BACKGROUND_KEY, current.background)
  } catch {
    // Blocked: the choice lasts until the page closes.
  }
  apply()
  for (const l of listeners) l()
}

export function useAppearance(): Appearance {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, getAppearance)
}

/** Apply the choice, and follow the device when it switches between light and dark. */
export function startAppearance(): void {
  apply()
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply)
}
