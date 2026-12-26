import type { Library } from '../content/library.ts'
import type { Ability, Enemy, Item, ItemKind } from '../content/schema.ts'
import type { CompanionSheet } from '../engine/companion.ts'
import type { RangerSheet } from '../engine/ranger.ts'
import { maxUses, type HeldCounts } from '../engine/slots.ts'
import { itemSpells } from '../engine/spellbook.ts'

/** What a card is about, which sets its colour. */
export type CardTone = 'heroic' | 'spell' | 'gear' | 'herb' | 'magic' | 'enemy'

/** Potions share the herbs' colour, as both are used up; the rare items of a supplement count as plain gear. */
const ITEM_TONES: Record<ItemKind, CardTone> = {
  basic: 'gear',
  rare: 'gear',
  herb: 'herb',
  potion: 'herb',
  magicalEquipment: 'magic',
  magicItem: 'magic',
  magicWeapon: 'magic',
  scroll: 'magic',
}

/** One cut-out card, before it is laid out. All text comes from the player's own content. */
export interface PrintCard {
  tone: CardTone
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
    return text ? [{ tone: ability?.isSpell ? 'spell' : 'heroic', kind: abilityKind(ability), name, text, owner }] : []
  })
}

/** One card per item. Repeats share a card with a count, unless each has its own uses to tick off. */
function gearCards(items: (Item | undefined)[], held: HeldCounts, tags: (i: Item) => string[], owner: string): PrintCard[] {
  const cards = new Map<string, PrintCard>()
  items.forEach((item, n) => {
    if (!item?.description) return
    const uses = maxUses(items, n, held)
    const key = uses ? `${item.id}#${n}` : item.id
    const same = cards.get(key)
    if (same) same.count = (same.count ?? 1) + 1
    else cards.set(key, { tone: ITEM_TONES[item.kind], kind: 'Gear', name: item.name, text: item.description, tags: tags(item), owner, uses })
  })
  return [...cards.values()]
}

export function rangerCards(sheet: RangerSheet, held: HeldCounts, tags: (i: Item) => string[]): PrintCard[] {
  const owner = sheet.name || 'Ranger'
  const abilities = [...sheet.classAbilities, ...sheet.abilities.map((a) => ({ name: a.name, ability: a })), ...itemSpells(sheet.spellbook, sheet.rings)]
  return [...abilityCards(abilities, owner), ...gearCards(sheet.items, held, tags, owner)]
}

export function companionCards(sheet: CompanionSheet, held: HeldCounts, lib: Library, tags: (i: Item) => string[]): PrintCard[] {
  const owner = sheet.name || sheet.companion?.name || 'Companion'
  const items = sheet.gear.map((g) => (g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined))
  return [...abilityCards(sheet.abilities, owner), ...gearCards(items, held, tags, owner)]
}

/** An enemy type's card, on screen and on paper. */
export function enemyCard(e: Enemy, portrait?: string, scenarioTitle?: string): PrintCard {
  return {
    tone: 'enemy',
    kind: e.notes ?? '',
    name: e.name,
    text: e.description ?? '',
    owner: scenarioTitle || undefined,
    portrait,
    enemy: { stats: e.stats, xp: e.xp },
  }
}

/** A card's size in playing cards. */
export interface CardSpan {
  cols: number
  rows: number
}

export interface CardPlace {
  page: number
  col: number
  row: number
}

/** Cards along each side of a page. */
export const PAGE_SIDE = 3

/** Put each card in the first free place it fits, page by page, so small cards fill the gaps large ones leave. */
export function packCards(spans: CardSpan[]): CardPlace[] {
  const pages: boolean[][] = []
  return spans.map(({ cols, rows }) => {
    for (let page = 0; ; page++) {
      const taken = (pages[page] ??= Array<boolean>(PAGE_SIDE * PAGE_SIDE).fill(false))
      for (let row = 0; row + rows <= PAGE_SIDE; row++) {
        for (let col = 0; col + cols <= PAGE_SIDE; col++) {
          const cells = Array.from({ length: cols * rows }, (_, n) => (row + Math.floor(n / cols)) * PAGE_SIDE + col + (n % cols))
          if (cells.some((c) => taken[c])) continue
          for (const c of cells) taken[c] = true
          return { page, col, row }
        }
      }
    }
  })
}
