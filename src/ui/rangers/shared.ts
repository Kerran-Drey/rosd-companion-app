import type { Library } from '../../content/library.ts'
import type { Ability, Item, ItemKind, Limitation, Trait } from '../../content/schema.ts'
import type { RangerBuild, RangerSheet } from '../../engine/ranger.ts'
import type { RulesTables } from '../../engine/rules.ts'
import type { RangerRecord } from '../../storage/rangers.ts'
import type { PickerEntry } from '../components.tsx'
import { fmt } from '../util.ts'

export interface EditorProps {
  record: RangerRecord
  sheet: RangerSheet
  lib: Library
  rules: RulesTables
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

export function itemTags(i: Item): string[] {
  const tags: string[] = []
  if (i.kind !== 'basic') tags.push(ITEM_KIND_LABELS[i.kind])
  if (i.utility) tags.push('utility')
  if (i.slotModifier) tags.push(`${i.slotModifier > 0 ? '+' : ''}${i.slotModifier} slot`)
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
 * features (such as the built-in homebrew class's) don't count, so with the
 * core book alone both are false.
 */
export function generalTraitRules(lib: Library): { traits: boolean; limitations: boolean } {
  return {
    traits: lib.tables.traits.all.some((t) => !lib.classOnlyTraits.has(t.id)),
    limitations: lib.tables.limitations.all.some((l) => l.severity !== 'class'),
  }
}
