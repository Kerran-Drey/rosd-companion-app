// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

let deviceDark = false
let deviceChanged = () => {}
const root = document.documentElement

/** The module as it is after opening the app again. */
async function open() {
  vi.resetModules()
  const appearance = await import('./appearance.ts')
  appearance.startAppearance()
  return appearance
}

beforeEach(() => {
  localStorage.clear()
  deviceDark = false
  window.matchMedia = (() => ({
    get matches() {
      return deviceDark
    },
    addEventListener: (_: string, f: () => void) => (deviceChanged = f),
  })) as unknown as typeof window.matchMedia
})

describe('appearance', () => {
  it('follows the device until the player picks a theme', async () => {
    const { setAppearance } = await open()
    expect(root.dataset).toMatchObject({ mode: 'light', background: 'parchment' })
    deviceDark = true
    deviceChanged()
    expect(root.dataset.mode).toBe('dark')
    setAppearance({ mode: 'light' })
    deviceChanged()
    expect(root.dataset.mode).toBe('light')
  })

  it('remembers both choices', async () => {
    const first = await open()
    first.setAppearance({ mode: 'dark' })
    first.setAppearance({ background: 'mist' })
    const again = await open()
    expect(again.getAppearance()).toEqual({ mode: 'dark', background: 'mist' })
    expect(root.dataset).toMatchObject({ mode: 'dark', background: 'mist' })
  })

  it('falls back to the defaults for a choice it does not know', async () => {
    localStorage.setItem('rosd-mode', 'sepia')
    localStorage.setItem('rosd-background', 'lava')
    expect((await open()).getAppearance()).toEqual({ mode: 'device', background: 'parchment' })
  })
})
