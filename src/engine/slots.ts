import type { Item, Trait } from '../content/schema.ts'
import { hasHook } from '../content/library.ts'
import type { RulesTables } from './rules.ts'
import type { Warning } from './types.ts'

export interface SlotInput {
  /** Items in slot order; an item listed twice takes two slots. */
  items: Item[]
  /** Every active trait, including class traits. */
  traits: Trait[]
  favouredWeaponId?: string
  favouredEquipmentId?: string
  knivesInBelt: number
  scrollsInBag: number
}

export interface SlotAdjustment {
  reason: string
  slots: number
}

export interface SlotResult {
  /** Slots the ranger can fill. */
  open: number
  /** Slot entries filled. */
  used: number
  modifier: number
  adjustments: SlotAdjustment[]
  warnings: Warning[]
}

/**
 * Item slots, ported from the sheet's slot modifier column. Where the
 * sheet's formula disagreed with the rule it described, this follows the
 * rule:
 * - trait slot modifiers count (the sheet only looked up items);
 * - a throwing knife master fits two knives in a slot, so knives need
 *   ceil(n / 2) slots;
 * - a scrollmaster fits three scrolls in a slot, so scrolls cost
 *   ceil(n / 3) slots (the sheet added them as a bonus instead).
 */
export function computeSlots(input: SlotInput, rules: RulesTables): SlotResult {
  const cfg = rules.itemSlots
  const adjustments: SlotAdjustment[] = []
  const add = (reason: string, slots: number) => {
    if (slots !== 0) adjustments.push({ reason, slots })
  }
  const traitActive = (hook: Parameters<typeof hasHook>[1]) => input.traits.some((t) => hasHook(t, hook))

  for (const item of input.items) add(`item:${item.id}`, item.slotModifier)
  for (const trait of input.traits) add(`trait:${trait.id}`, trait.slotModifier)

  const knifeMaster = traitActive('throwingKnifeMaster')
  // A knife that is always free has its own slot modifier.
  const takesSlot = (i: Item) => i.slotModifier <= 0
  const loose = input.items.filter((i) => hasHook(i, 'throwingKnife') && takesSlot(i)).length
  if (loose > 0) {
    const free = cfg.firstThrowingKnifeFree ? 1 : 0
    const remaining = Math.max(0, loose - free)
    const needed = knifeMaster ? Math.ceil(remaining / cfg.throwingKnivesPerSlotForMaster) : remaining
    add('throwingKnives', loose - needed)
  } else if (cfg.firstDaggerFree && input.items.some((i) => hasHook(i, 'dagger') && takesSlot(i))) {
    add('firstDagger', 1)
  }

  if (traitActive('spellbookCaster') && input.items.some((i) => hasHook(i, 'spellbook'))) {
    add('spellbookCaster', 1)
  }

  if (
    traitActive('favouredWeapon') &&
    input.favouredWeaponId &&
    input.items.some((i) => i.id === input.favouredWeaponId)
  ) {
    add('favouredWeapon', 1)
  }
  if (
    traitActive('favouredMagicalEquipment') &&
    input.favouredEquipmentId &&
    input.items.some((i) => i.id === input.favouredEquipmentId)
  ) {
    add('favouredMagicalEquipment', 1)
  }

  if (input.items.some((i) => hasHook(i, 'throwingKnifeBelt')) && input.knivesInBelt > 0) {
    const extra = Math.max(0, input.knivesInBelt - 1)
    const needed = knifeMaster ? Math.ceil(extra / cfg.throwingKnivesPerSlotForMaster) : extra
    add('knifeBelt', -needed)
  }

  if (input.items.some((i) => hasHook(i, 'scrollBag')) && input.scrollsInBag > 0) {
    const n = input.scrollsInBag
    const needed = traitActive('scrollmaster') ? Math.ceil(n / cfg.scrollsPerSlotForScrollmaster) : n
    add('scrollBag', -needed)
  }

  const modifier = adjustments.reduce((s, a) => s + a.slots, 0)
  const open = Math.max(cfg.minSlots, Math.min(cfg.maxSlots, cfg.baseSlots + modifier))
  const used = input.items.length
  const warnings: Warning[] = []
  if (used > open) {
    warnings.push({
      code: 'slots.over',
      message: `${used} items carried but only ${open} item slots are open.`,
    })
  }
  return { open, used, modifier, adjustments, warnings }
}
