/**
 * Core vocabulary of the rules engine.
 *
 * Stat and skill keys are the game's generic terms and the labels the app
 * shows. Everything else (names, descriptions, numbers from the books) comes
 * from content packs and rules tables that the player imports.
 */

export const STAT_KEYS = ['move', 'fight', 'shoot', 'armour', 'will', 'health'] as const
export type StatKey = (typeof STAT_KEYS)[number]
export type Stats = Record<StatKey, number>

/** Stats that a level-up can raise (Armour only changes through gear). */
export const IMPROVABLE_STATS = ['move', 'fight', 'shoot', 'will', 'health'] as const
export type ImprovableStat = (typeof IMPROVABLE_STATS)[number]

export const SKILL_KEYS = [
  'acrobatics',
  'ancientLore',
  'armoury',
  'climb',
  'leadership',
  'navigation',
  'perception',
  'pickLock',
  'readRunes',
  'stealth',
  'strength',
  'survival',
  'swim',
  'track',
  'traps',
] as const
export type SkillKey = (typeof SKILL_KEYS)[number]
export type Skills = Record<SkillKey, number>

export const STAT_LABELS: Record<StatKey, string> = {
  move: 'Move',
  fight: 'Fight',
  shoot: 'Shoot',
  armour: 'Armour',
  will: 'Will',
  health: 'Health',
}

export const SKILL_LABELS: Record<SkillKey, string> = {
  acrobatics: 'Acrobatics',
  ancientLore: 'Ancient Lore',
  armoury: 'Armoury',
  climb: 'Climb',
  leadership: 'Leadership',
  navigation: 'Navigation',
  perception: 'Perception',
  pickLock: 'Pick Lock',
  readRunes: 'Read Runes',
  stealth: 'Stealth',
  strength: 'Strength',
  survival: 'Survival',
  swim: 'Swim',
  track: 'Track',
  traps: 'Traps',
}

export function zeroStats(): Stats {
  return { move: 0, fight: 0, shoot: 0, armour: 0, will: 0, health: 0 }
}

export function zeroSkills(): Skills {
  return Object.fromEntries(SKILL_KEYS.map((k) => [k, 0])) as Skills
}

/** A message the UI shows next to a result. Codes are stable for tests. */
export interface Warning {
  code: string
  message: string
}
