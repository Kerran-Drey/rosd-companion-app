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

/** Ids of traits and limitations that only come with a class. */
export function classFeatureIds(lib: Library): Set<string> {
  const ids = new Set<string>()
  for (const c of lib.tables.classes.all) {
    for (const f of [...c.traits, ...c.limitations]) {
      const e = (f.ref && (lib.tables.traits.byId.get(f.ref) ?? lib.tables.limitations.byId.get(f.ref))) ||
        lib.tables.traits.byHash.get(f.nameHash) ||
        lib.tables.limitations.byHash.get(f.nameHash)
      if (e) ids.add(e.id)
    }
  }
  return ids
}

export function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}
