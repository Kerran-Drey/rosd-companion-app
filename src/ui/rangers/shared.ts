import type { Library } from '../../content/library.ts'
import type { Ability, Item, ItemKind, Limitation, Trait } from '../../content/schema.ts'
import { STARTING_SKILL_BONUS, type CompanionSheet } from '../../engine/companion.ts'
import { itemSpells } from '../../engine/spellbook.ts'
import type { RangerBuild, RangerSheet } from '../../engine/ranger.ts'
import type { CompanionProgressionRow, RulesTables } from '../../engine/rules.ts'
import { SKILL_LABELS, STAT_LABELS, type SkillKey } from '../../engine/types.ts'
import type { RangerRecord } from '../../storage/rangers.ts'
import type { PickerEntry } from '../components.tsx'
import { fmt } from '../util.ts'

export interface EditorProps {
  record: RangerRecord
  sheet: RangerSheet
  lib: Library
  rules: RulesTables
  /** XP from the campaign log, which every ranger gains. */
  logXp: number
  setRecord: (f: (r: RangerRecord) => RangerRecord) => void
  setBuild: (f: (b: RangerBuild) => RangerBuild) => void
}

const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  basic: 'basic',
  magicalEquipment: 'magical equipment',
  magicItem: 'magic item',
  potion: 'potion',
  herb: 'herb',
  magicWeapon: 'magic weapon',
  rare: 'rare',
  scroll: 'scroll',
}

export const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name)

export function abilityTags(a: Ability): string[] {
  const tags = [a.isSpell ? 'spell' : 'heroic']
  if (a.classOnly) tags.push('class only')
  if (a.rare) tags.push('rare')
  return tags
}

/** Slots taken, when that is not the usual one. An item that also makes room for others shows what it adds. */
function slotTag(taken: number): string[] {
  if (taken === 1) return []
  return [taken < 0 ? `adds ${-taken} slot${taken === -1 ? '' : 's'}` : `${taken} slots`]
}

/** Tags for a printed sheet or card, without the item slots. */
export const printItemTags = (i: Item): string[] => itemTags(i, 1)

/** `taken` is the slots it takes where it is, when that is not what its listing says. */
export function itemTags(i: Item, taken = 1 - i.slotModifier): string[] {
  const tags: string[] = []
  if (i.kind !== 'basic') tags.push(ITEM_KIND_LABELS[i.kind])
  if (i.utility) tags.push('utility')
  tags.push(...slotTag(taken))
  if (i.maxUses) tags.push(`${i.maxUses} use${i.maxUses === 1 ? '' : 's'}`)
  return tags
}

export const traitTags = (t: Trait): string[] => [`${fmt(t.buildPoints)} BP`]

export function limitationTags(l: Limitation): string[] {
  return [l.severity, ...(l.refund ? [`+${fmt(l.refund)} BP`] : [])]
}

export const toEntry = <T extends { id: string; name: string; description?: string }>(
  e: T,
  tags: (e: T) => string[],
): PickerEntry => ({ id: e.id, name: e.name, description: e.description, tags: tags(e) })

export function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

/**
 * Whether trait and limitation rules for any ranger are loaded. Class
 * features (such as a homebrew class's) don't count, so with the
 * core book alone both are false.
 */
export function generalTraitRules(lib: Library): { traits: boolean; limitations: boolean } {
  return {
    traits: lib.tables.traits.all.some((t) => !lib.classOnlyTraits.has(t.id)),
    limitations: lib.tables.limitations.all.some((l) => l.severity !== 'class'),
  }
}

/** Without trait or limitation rules loaded (such as the core book alone) a ranger's section has nothing to show. */
export function hasTraitRules(sheet: RangerSheet, lib: Library): boolean {
  const rulesFor = generalTraitRules(lib)
  return rulesFor.traits || rulesFor.limitations || sheet.traits.length + sheet.limitations.length > 0
}

/** A progression reward in the app's own words, built from the rules table's numbers. */
export function rewardLabel(row: CompanionProgressionRow): string {
  const plus = `+${fmt(row.amount)}`
  switch (row.reward) {
    case 'fightOrShoot':
      return `${plus} Fight or Shoot`
    case 'skill':
      return `${plus} to one skill${row.max === undefined ? '' : ` (up to +${fmt(row.max)})`}`
    case 'heroicAbility':
      return 'One heroic ability'
    default:
      return `${plus} ${STAT_LABELS[row.reward]}`
  }
}

/** Class and chosen abilities, with the keys their tick boxes are saved under. */
export function rangerAbilityRows(sheet: RangerSheet): { key: string; name: string; description?: string; tags: string[] }[] {
  return [
    ...sheet.classAbilities.map((a) => ({ key: `class:${a.name}`, name: a.name, description: a.description, tags: ['class'] })),
    ...sheet.abilities.map((a, n) => ({ key: `${a.id}#${n}`, name: a.name, description: a.description, tags: abilityTags(a) })),
    ...itemSpells(sheet.spellbook, sheet.rings).map(({ key, name, ability }) => ({ key, name, description: ability.description, tags: abilityTags(ability) })),
  ]
}

/** The skill bonuses in a companion's listing, as written there. */
function listedCompanionSkills(cs: CompanionSheet): string[] {
  return (cs.companion?.traitsAndSkills ?? '')
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter((x) => /[+-]\s*\d+\s*$/.test(x))
}

/** The skill every companion but an animal may raise at the start, shown as the first progression reward. */
export const STARTING_SKILL_LABEL = `+${STARTING_SKILL_BONUS} to one skill at level 0`

/** The listed skills and the one the player raised at the start. */
export function startingCompanionSkills(cs: CompanionSheet, startingSkill: SkillKey | undefined): string[] {
  const own = startingSkill && cs.startingSkillOptions.includes(startingSkill)
  return [...listedCompanionSkills(cs), ...(own ? [`${SKILL_LABELS[startingSkill]} +${STARTING_SKILL_BONUS}`] : [])]
}

/** Skills raised through progression, with their new bonus. */
export function companionSkillGains(cs: CompanionSheet): string[] {
  const raised = cs.progression.steps
    .filter((x) => x.reached && x.row.reward === 'skill' && x.choice)
    .map((x) => x.choice as SkillKey)
  return [...new Set(raised)].map((k) => `${SKILL_LABELS[k]} +${fmt(cs.skills[k] ?? 0)}`)
}
