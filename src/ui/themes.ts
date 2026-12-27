import type { CSSProperties } from 'react'

/**
 * Colour schemes a player can give each ranger. Each sets the accent used for
 * buttons, bars and highlights, in a light and a dark variant, plus a soft
 * tint for the page behind the ranger.
 */
export interface Theme {
  id: string
  label: string
  light: { accent: string; tint: string }
  dark: { accent: string; tint: string }
}

/** The default scheme has no tint of its own: it shows the background picked for the app. */
const APP_PAPER = 'var(--app-paper)'

export const THEMES: Theme[] = [
  { id: 'forest', label: 'Forest', light: { accent: '#2f5d46', tint: APP_PAPER }, dark: { accent: '#8fc4a6', tint: APP_PAPER } },
  { id: 'crimson', label: 'Crimson', light: { accent: '#8e2a2a', tint: '#f6ece8' }, dark: { accent: '#ec9a8f', tint: '#1c1515' } },
  { id: 'midnight', label: 'Midnight', light: { accent: '#2c4a7a', tint: '#ebeff5' }, dark: { accent: '#9db8e6', tint: '#13171e' } },
  { id: 'amber', label: 'Amber', light: { accent: '#8a5a12', tint: '#f7f0e0' }, dark: { accent: '#e8bd6c', tint: '#1c1912' } },
  { id: 'violet', label: 'Violet', light: { accent: '#5b3a82', tint: '#f1ecf5' }, dark: { accent: '#c5a8e8', tint: '#18151d' } },
  { id: 'slate', label: 'Slate', light: { accent: '#3f4a52', tint: '#eef0f1' }, dark: { accent: '#b4c2cc', tint: '#151819' } },
  { id: 'teal', label: 'Teal', light: { accent: '#1f6a6a', tint: '#e8f2f1' }, dark: { accent: '#82cfc8', tint: '#121a1a' } },
]

export const DEFAULT_THEME = THEMES[0]

export function themeById(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? DEFAULT_THEME
}

/** CSS variables for a theme; index.css picks the light or dark pair. */
export function themeStyle(id: string | undefined): CSSProperties {
  const t = themeById(id)
  return {
    '--theme-accent-light': t.light.accent,
    '--theme-tint-light': t.light.tint,
    '--theme-accent-dark': t.dark.accent,
    '--theme-tint-dark': t.dark.tint,
  } as CSSProperties
}
