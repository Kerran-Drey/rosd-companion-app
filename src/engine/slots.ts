import type { HookId } from '../content/hooks.ts'
import type { Item, Trait } from '../content/schema.ts'
import { hasHook } from '../content/library.ts'
import type { RulesTables } from './rules.ts'
import type { Warning } from './types.ts'

/** Herbs that fit in one herb pouch. */
const HERBS_PER_POUCH = 2

/** How many knives and scrolls the belt and bag hold. */
export interface HeldCounts {
  knivesInBelt?: number
  scrollsInBag?: number
}

export interface SlotInput extends HeldCounts {
  /** Items in order, listed once for each one carried. An unknown item takes a slot. */
  items: (Item | undefined)[]
  /** Every active trait, including class traits. */
  traits: Trait[]
  favouredWeaponId?: string
  favouredEquipmentId?: string
  /** For items, by position, whose slots the usual rules don't decide, such as a companion's own equipment. */
  fixed?: (FixedSlots | undefined)[]
}

export interface FixedSlots {
  slots: number
  label?: string
}

export interface ItemSlots {
  /** Slots this entry takes. The first of several items that share a slot takes it for all of them. */
  slots: number
  /** Such as "Slot 1", "Slots 2–3", "In pouch" or "No slot". */
  label: string
  /** Past the slots there are. */
  over: boolean
}

export interface SlotResult {
  /** Where each item is, in the order given. */
  items: ItemSlots[]
  /** Labels of the slots left. */
  empty: string[]
  /** Slots the items take. */
  taken: number
  /** Slots there are. */
  total: number
  /** Items carried, and how many entries there is room for at one line per item, as the spreadsheet counted. */
  used: number
  open: number
  /** Herbs in the pouches, and how many fit. */
  pouch: { held: number; room: number }
  warnings: Warning[]
}

/**
 * Uses of the item at a place in the list: its own, or one for each knife in a
 * belt or scroll in a bag. Only the first belt or bag holds any.
 */
export function maxUses(items: (Item | undefined)[], n: number, held: HeldCounts): number | undefined {
  const isFirst = (hook: HookId) => items.findIndex((i) => hasHook(i, hook)) === n
  if (isFirst('throwingKnifeBelt')) return held.knivesInBelt || undefined
  if (isFirst('scrollBag')) return held.scrollsInBag || undefined
  return items[n]?.maxUses
}

/** Slots an item takes on its own. One that opens more slots than it fills takes none. */
const ownSlots = (item: Item | undefined): number => Math.max(0, 1 - (item?.slotModifier ?? 0))

const isScroll = (item: Item | undefined) => item?.kind === 'scroll' || hasHook(item, 'scroll')

/**
 * Item slots. Each item takes the slots its listing says, except that:
 * - the first throwing knife or dagger is free;
 * - a throwing knife master fits several knives in a slot, and a
 *   scrollmaster several scrolls;
 * - herbs in a herb pouch take none;
 * - one spellbook is free for a spellbook caster, and a favoured weapon or
 *   piece of equipment takes one slot less;
 * - knives in a knife belt and scrolls in a scroll bag count like loose ones,
 *   but the belt or bag takes the slots for them.
 */
export function computeSlots(input: SlotInput, rules: { itemSlots: RulesTables['itemSlots'] }): SlotResult {
  const cfg = rules.itemSlots
  const { items, fixed = [] } = input
  const traitActive = (hook: Parameters<typeof hasHook>[1]) => input.traits.some((t) => hasHook(t, hook))
  const slots = items.map((item, n) => fixed[n]?.slots ?? ownSlots(item))
  /** Add what a belt or bag holds after the listed items, each taking a slot for now. Returns the positions. */
  const unpack = (holder: number, count = 0) => (holder < 0 ? [] : Array.from({ length: count }, () => slots.push(1) - 1))
  const belt = items.findIndex((i) => hasHook(i, 'throwingKnifeBelt'))
  const inBelt = unpack(belt, input.knivesInBelt)
  const bag = items.findIndex((i) => hasHook(i, 'scrollBag'))
  const inBag = unpack(bag, input.scrollsInBag)
  /** By position: the item whose slot this one shares. */
  const sharesWith = new Map<number, number>()
  const inPouch = new Set<number>()

  /** Positions of items that take a slot under the usual rules. */
  const loose = (test: (i: Item | undefined) => boolean) => items.flatMap((item, n) => (!fixed[n] && slots[n] > 0 && test(item) ? [n] : []))
  /** Fit several items in one slot. */
  const share = (positions: number[], perSlot: number) =>
    positions.forEach((n, k) => {
      if (k % perSlot === 0) return
      slots[n] = 0
      sharesWith.set(n, positions[k - (k % perSlot)])
    })
  const oneLess = (test: (i: Item) => boolean) => {
    const n = items.findIndex((item, k) => !!item && slots[k] > 0 && test(item))
    if (n >= 0) slots[n] -= 1
  }

  const herbs = loose((i) => i?.kind === 'herb')
  const pouchRoom = HERBS_PER_POUCH * items.filter((i) => hasHook(i, 'herbPouch')).length
  for (const n of herbs.slice(0, pouchRoom)) {
    slots[n] = 0
    inPouch.add(n)
  }

  const perKnifeSlot = traitActive('throwingKnifeMaster') ? cfg.throwingKnivesPerSlotForMaster : 1
  const knives = [...loose((i) => hasHook(i, 'throwingKnife')), ...inBelt]
  const daggers = loose((i) => hasHook(i, 'dagger'))
  // One of them is free: the dagger, when the knives need as many slots without the free one.
  const needed = (count: number) => Math.ceil(count / perKnifeSlot)
  const knifeSaves = cfg.firstThrowingKnifeFree && needed(knives.length - 1) < needed(knives.length)
  if (cfg.firstDaggerFree && daggers.length && !(knives.length && knifeSaves)) slots[daggers[0]] = 0
  else if (cfg.firstThrowingKnifeFree && knives.length) slots[knives.shift()!] = 0
  share(knives, perKnifeSlot)

  if (traitActive('scrollmaster')) share([...loose(isScroll), ...inBag], cfg.scrollsPerSlotForScrollmaster)

  if (traitActive('spellbookCaster')) oneLess((i) => hasHook(i, 'spellbook'))
  if (traitActive('favouredWeapon')) oneLess((i) => i.id === input.favouredWeaponId)
  if (traitActive('favouredMagicalEquipment')) oneLess((i) => i.id === input.favouredEquipmentId)

  for (const n of inBelt) slots[belt] += slots[n]
  for (const n of inBag) slots[bag] += slots[n]

  const extra =
    input.traits.reduce((s, t) => s + t.slotModifier, 0) + items.reduce((s, i) => s + Math.max(0, (i?.slotModifier ?? 0) - 1), 0)
  const total = Math.max(cfg.minSlots, Math.min(cfg.maxSlots, cfg.baseSlots + extra))

  let taken = 0
  const placed = slots.slice(0, items.length).map((n, k): ItemSlots => {
    if (n === 0) {
      return { slots: 0, label: fixed[k]?.label ?? (inPouch.has(k) ? 'In pouch' : 'No slot'), over: false }
    }
    const first = taken + 1
    taken += n
    return { slots: n, label: n === 1 ? `Slot ${first}` : `Slots ${first}–${taken}`, over: taken > total }
  })
  for (const [n, k] of sharesWith) if (n < items.length) placed[n] = { ...placed[k], slots: 0 }

  const warnings: Warning[] = []
  if (taken > total) {
    warnings.push({ code: 'slots.over', message: `The items take ${taken} item slots, but there are only ${total}.` })
  }
  return {
    items: placed,
    empty: Array.from({ length: Math.max(0, total - taken) }, (_, k) => `Slot ${taken + k + 1}`),
    taken,
    total,
    used: items.length,
    open: total - taken + items.length,
    pouch: { held: inPouch.size, room: pouchRoom },
    warnings,
  }
}
