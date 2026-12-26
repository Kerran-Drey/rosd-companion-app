import { hasHook, type Library } from '../content/library.ts'
import type { Ability, Item } from '../content/schema.ts'

/** What the player put in a spellbook and in spell rings. */
export interface SpellbookChoices {
  /** The spell saved for a later scenario. */
  savedSpellId?: string
  /** The spell in the open slot, if that was bought. */
  openSpellId?: string
  /** The spell of the ring at the same place in the item list, or an empty string. */
  ringSpellIds?: string[]
}

export interface Spellbook {
  /** The item's name, from the player's own content. */
  name: string
  saved?: Ability
  open?: Ability
  /** Spells that can be saved: the ones the character knows without the book. */
  savedOptions: Ability[]
  /** Spells for the open slot. Missing when the slot was not bought. */
  openOptions?: Ability[]
}

export interface SpellRings {
  /** Spells that a ring can hold. */
  options: Ability[]
  /** The chosen spells, by place in the item list. */
  spells: (Ability | undefined)[]
  /** The items' names, by place in the item list. */
  names: string[]
}

const byName = (a: Ability, b: Ability) => a.name.localeCompare(b.name)
const generalSpells = (lib: Library) => lib.tables.abilities.all.filter((a) => a.isSpell && !a.classOnly).sort(byName)

/** The spellbook a character carries, if any. A choice that is no longer allowed counts as empty. */
export function computeSpellbook(
  items: (Item | undefined)[],
  known: (Ability | undefined)[],
  choices: SpellbookChoices,
  openSlot: boolean,
  lib: Library,
): Spellbook | undefined {
  const book = items.find((i) => hasHook(i, 'spellbook'))
  if (!book) return undefined
  const savedOptions = [...new Set(known)].filter((a): a is Ability => !!a?.isSpell).sort(byName)
  const openOptions = openSlot ? generalSpells(lib) : undefined
  return {
    name: book.name,
    saved: savedOptions.find((a) => a.id === choices.savedSpellId),
    open: openOptions?.find((a) => a.id === choices.openSpellId),
    savedOptions,
    openOptions,
  }
}

/** The spell rings a character carries, if any. Each holds its own spell. */
export function computeRings(items: (Item | undefined)[], choices: SpellbookChoices, lib: Library): SpellRings | undefined {
  if (!items.some((i) => hasHook(i, 'spellRing'))) return undefined
  const options = generalSpells(lib)
  return {
    options,
    spells: items.map((i, n) => (hasHook(i, 'spellRing') ? options.find((a) => a.id === choices.ringSpellIds?.[n]) : undefined)),
    names: items.map((i) => i?.name ?? ''),
  }
}

/** The spells that the book and rings add, named for where they come from. */
export function itemSpells(book: Spellbook | undefined, rings: SpellRings | undefined): { key: string; name: string; ability: Ability }[] {
  const spell = (key: string, label: string, a: Ability | undefined) => (a ? [{ key, name: `${a.name} (${label})`, ability: a }] : [])
  const seen = new Map<string, number>()
  return [
    ...(book ? [...spell(`saved:${book.saved?.id}`, 'Saved', book.saved), ...spell(`spellbook:${book.open?.id}`, book.name, book.open)] : []),
    ...(rings?.spells ?? []).flatMap((a, n) => {
      if (!a) return []
      const nth = seen.get(a.id) ?? 0
      seen.set(a.id, nth + 1)
      return spell(`ring:${a.id}#${nth}`, rings!.names[n], a)
    }),
  ]
}
