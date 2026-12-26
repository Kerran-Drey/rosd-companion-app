import { hasHook, type Library } from '../content/library.ts'
import type { Ability, Item } from '../content/schema.ts'

/** What the player put in a spellbook. */
export interface SpellbookChoices {
  /** The spell saved for a later scenario. */
  savedSpellId?: string
  /** The spell in the open slot, if that was bought. */
  openSpellId?: string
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
  const byName = (a: Ability, b: Ability) => a.name.localeCompare(b.name)
  const savedOptions = [...new Set(known)].filter((a): a is Ability => !!a?.isSpell).sort(byName)
  const openOptions = openSlot ? lib.tables.abilities.all.filter((a) => a.isSpell && !a.classOnly).sort(byName) : undefined
  return {
    name: book.name,
    saved: savedOptions.find((a) => a.id === choices.savedSpellId),
    open: openOptions?.find((a) => a.id === choices.openSpellId),
    savedOptions,
    openOptions,
  }
}

/** The spells the book adds, named for where they come from. */
export function spellbookSpells(book: Spellbook | undefined): { key: string; name: string; ability: Ability }[] {
  if (!book) return []
  const spell = (from: string, label: string, a: Ability | undefined) =>
    a ? [{ key: `${from}:${a.id}`, name: `${a.name} (${label})`, ability: a }] : []
  return [...spell('saved', 'Saved', book.saved), ...spell('spellbook', book.name, book.open)]
}
