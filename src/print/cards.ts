import type { Library } from '../content/library.ts'
import type { Ability, Enemy, Item } from '../content/schema.ts'
import type { CompanionSheet } from '../engine/companion.ts'
import type { RangerSheet } from '../engine/ranger.ts'

/** One cut-out card, before it is laid out. All text comes from the player's own content. */
export interface PrintCard {
  /** What it is, shown under the name, such as "Spell". */
  kind: string
  name: string
  text: string
  /** Short labels after the kind. */
  tags?: string[]
  /** Who or what it belongs to, at the foot of the card. */
  owner?: string
  /** How many of the same thing this one card stands for. */
  count?: number
  /** Boxes to tick for limited uses. */
  uses?: number
  portrait?: string
  /** An enemy's stat line and XP. */
  enemy?: Pick<Enemy, 'stats' | 'xp'>
}

const abilityKind = (a: Ability | undefined) => (a?.isSpell ? 'Spell' : 'Heroic ability')

interface AbilityRow {
  name: string
  description?: string
  ability?: Ability
}

/** One card per ability or spell. One taken twice gets two cards, as each is spent on its own. */
function abilityCards(rows: AbilityRow[], owner: string): PrintCard[] {
  return rows.flatMap(({ name, description, ability }) => {
    const text = ability?.description ?? description
    return text ? [{ kind: abilityKind(ability), name, text, owner }] : []
  })
}

/** One card per item. Repeats share a card with a count, unless each has its own uses to tick off. */
function gearCards(items: (Item | undefined)[], tags: (i: Item) => string[], owner: string): PrintCard[] {
  const cards = new Map<string, PrintCard>()
  items.forEach((item, n) => {
    if (!item?.description) return
    const key = item.maxUses ? `${item.id}#${n}` : item.id
    const same = cards.get(key)
    if (same) same.count = (same.count ?? 1) + 1
    else cards.set(key, { kind: 'Gear', name: item.name, text: item.description, tags: tags(item), owner, uses: item.maxUses })
  })
  return [...cards.values()]
}

export function rangerCards(sheet: RangerSheet, tags: (i: Item) => string[]): PrintCard[] {
  const owner = sheet.name || 'Ranger'
  const abilities = [...sheet.classAbilities, ...sheet.abilities.map((a) => ({ name: a.name, ability: a }))]
  return [...abilityCards(abilities, owner), ...gearCards(sheet.items, tags, owner)]
}

export function companionCards(sheet: CompanionSheet, lib: Library, tags: (i: Item) => string[]): PrintCard[] {
  const owner = sheet.name || sheet.companion?.name || 'Companion'
  const items = sheet.gear.map((g) => (g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined))
  return [...abilityCards(sheet.abilities, owner), ...gearCards(items, tags, owner)]
}

/** One card per enemy type in the scenario. Enemies missing from the library are left out. */
export function enemyCards(
  enemies: (Enemy | undefined)[],
  portraits: Record<string, string>,
  scenarioTitle: string,
): PrintCard[] {
  return enemies.flatMap((e) =>
    e
      ? [
          {
            kind: e.notes ?? '',
            name: e.name,
            text: e.description ?? '',
            owner: scenarioTitle || undefined,
            portrait: portraits[e.nameHash],
            enemy: { stats: e.stats, xp: e.xp },
          },
        ]
      : [],
  )
}

/** How many figures' health one enemy card can track, given the boxes that fit in a row. */
export function healthRows(health: number | null, perRow: number, maxRows: number): number {
  if (!health || health < 1) return 0
  return Math.max(1, Math.min(4, Math.floor(maxRows / Math.ceil(health / perRow))))
}

export function chunk<T>(xs: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(xs.length / size) }, (_, n) => xs.slice(n * size, (n + 1) * size))
}

/** The largest n in [0, max] for which fits(n) holds, when fits holds up to some point and not after. */
export function largestFitting(max: number, fits: (n: number) => boolean): number {
  let lo = 0
  let hi = max
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (fits(mid)) lo = mid
    else hi = mid - 1
  }
  return lo
}
