import { hasHook, type Library } from '../content/library.ts'
import { nameKey } from '../content/names.ts'
import type { Ability, Companion, Item, Trait } from '../content/schema.ts'
import { POISON_NOTE } from './ranger.ts'
import type { CompanionProgressionRow, RulesTables } from './rules.ts'
import { readNumber } from './numbers.ts'
import { computeSlots, type FixedSlots, type SlotResult } from './slots.ts'
import { computeRings, computeSpellbook, itemSpells, type SpellRings, type Spellbook, type SpellbookChoices } from './spellbook.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_KEYS, type SkillKey, type StatKey, type Stats, type Warning } from './types.ts'

/** Items a companion can carry on top of its own equipment, one slot each. */
const COMPANION_SLOTS = 2
/** Bonus to one skill of the player's choice when a companion joins. */
export const STARTING_SKILL_BONUS = 3

export interface CompanionState extends SpellbookChoices {
  /** Player's name for this companion. */
  name: string
  companionId: string
  injuries: string[]
  diseased: boolean
  /** One action per activation; see POISON_NOTE. */
  poisoned?: boolean
  badlyWounded: boolean
  /** Hunger level shared with the ranger. */
  hunger: number
  /** Manual stat adjustments, on top of progression rewards. */
  progression: Partial<Stats>
  /** Progression points earned so far. */
  progressionPoints?: number
  /** Reward choices by the table row's points: a stat, skill key or ability id. */
  progressionChoices?: Record<string, string>
  gear?: CompanionGear[]
  knivesInBelt?: number
  scrollsInBag?: number
  /** The skill the player raised when the companion joined. */
  startingSkill?: SkillKey
  /** The companion's traits. Missing until first edited: then they start from the companion's listing. */
  traits?: CompanionGear[]
  /** Heroic abilities and spells the player added (ability ids), such as spells chosen before a scenario. */
  extraAbilities?: string[]
  /** Older records: hardship flag from before traits were tracked. */
  hardy: boolean
}

/** One heroic ability or spell on a companion's card. */
export interface CompanionAbility {
  /** Stable key for tick boxes. */
  key: string
  name: string
  ability?: Ability
  from: 'listed' | 'progression' | 'added' | 'item'
}

export interface CompanionTrait {
  name: string
  trait?: Trait
}

export interface CompanionGear {
  name: string
  /** The library item, when the name matches one. */
  itemId?: string
}

export interface ProgressionStep {
  row: CompanionProgressionRow
  reached: boolean
  /** The player's choice, for rewards that need one. */
  choice?: string
  /** Reached, but the reward still needs a choice. */
  pending: boolean
}

export interface CompanionSheet {
  name: string
  companion: Companion | undefined
  stats: Partial<Record<keyof Stats, number | null>>
  /** Skills from the companion's listing, with progression gains. */
  skills: Partial<Record<SkillKey, number>>
  /** Heroic abilities and spells: listed, chosen through progression, or added. */
  abilities: CompanionAbility[]
  /** Parts of the spells listing that name no ability, such as how many spells to choose. */
  spellNotes: string[]
  traits: CompanionTrait[]
  /** Starting traits as stored (with library ids), for editing. */
  traitList: CompanionGear[]
  progression: { steps: ProgressionStep[]; next: number | undefined }
  gear: CompanionGear[]
  slots: SlotResult
  spellbook?: Spellbook
  rings?: SpellRings
  /** Skills the starting bonus can go to: any that the listing doesn't have. None for an animal. */
  startingSkillOptions: SkillKey[]
  recruitmentCost: number | null
  warnings: Warning[]
}

const STAT_SET = new Set<string>(STAT_KEYS)
const SKILL_SET = new Set<string>(SKILL_KEYS)

/** Skill bonuses written in a companion's listing, such as "Climb +2, Stealth +4". */
export function parseCompanionSkills(text: string | undefined): Partial<Record<SkillKey, number>> {
  const out: Partial<Record<SkillKey, number>> = {}
  if (!text) return out
  for (const k of SKILL_KEYS) {
    const label = SKILL_LABELS[k].replace(/ /g, '\\s*')
    const m = new RegExp(`\\b${label}\\s*([+-]\\s*\\d+)`, 'i').exec(text)
    if (m) out[k] = Number(m[1].replace(/\s/g, ''))
  }
  return out
}

/** The companion's listed gear, split into items and matched to the library by name. */
export function startingGear(companion: Companion | undefined, lib: Library): CompanionGear[] {
  if (!companion?.gear) return []
  return companion.gear
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name, itemId: findItem(name, lib) }))
}

function findItem(name: string, lib: Library): string | undefined {
  const items = lib.tables.items.all
  return findByName(name, items) ?? findByName(nameKey(name).replace(/s$/, ''), items)
}

/** Animals carry nothing, and have only the skills in their listing. */
const isAnimal = (companion: Companion | undefined) => /\banimal\b/i.test(companion?.traitsAndSkills ?? '')

/** Slots that a companion's own description adds, such as for scrolls carried on someone's behalf. */
function describedSlots(companion: Companion | undefined): number {
  const m = /\bcan\s+carry\s+(\w+)\s+scrolls|\balways\s+carry\s+(\w+)\s+additional\s+weapon/i.exec(companion?.description ?? '')
  return readNumber(m?.[1] ?? m?.[2]) ?? 0
}

/**
 * A companion's item slots. Its own equipment takes none. A magic version of
 * something it is equipped with takes one, whatever its size.
 */
function companionSlots(state: CompanionState, gear: CompanionGear[], companion: Companion | undefined, traits: CompanionTrait[], lib: Library, rules: RulesTables): SlotResult {
  const own = startingGear(companion, lib)
  const item = (g: CompanionGear) => (g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined)
  const kinds = new Set(own.flatMap((g) => item(g)?.nameHash ?? []))
  const fixedSlots = (i: Item | undefined): FixedSlots | undefined =>
    i?.kind === 'magicWeapon' && kinds.has(i.baseHash) && i.slotModifier < 0 ? { slots: 1 } : undefined
  const fixed = gear.map((g): FixedSlots | undefined => {
    const k = own.findIndex((o) => (o.itemId && g.itemId ? o.itemId === g.itemId : nameKey(o.name) === nameKey(g.name)))
    if (k < 0) return fixedSlots(item(g))
    own.splice(k, 1)
    return { slots: 0, label: 'Equipment' }
  })
  return computeSlots(
    { items: gear.map(item), traits: traits.flatMap((t) => t.trait ?? []), fixed, knivesInBelt: state.knivesInBelt, scrollsInBag: state.scrollsInBag },
    {
      itemSlots: {
        ...rules.itemSlots,
        baseSlots: isAnimal(companion) ? 0 : COMPANION_SLOTS + describedSlots(companion),
        minSlots: 0,
        // A free knife or dagger is for rangers.
        firstThrowingKnifeFree: false,
        firstDaggerFree: false,
      },
    },
  )
}

/** Traits in a companion's listing: the parts that are not skill bonuses, matched to the library. */
export function startingTraits(companion: Companion | undefined, lib: Library): CompanionGear[] {
  if (!companion?.traitsAndSkills) return []
  return companion.traitsAndSkills
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s && !/[+-]\s*\d+\s*$/.test(s))
    .map((name) => ({ name, itemId: findByName(name, lib.tables.traits.all) }))
}

/** Abilities named in a companion's spells listing, such as "Heal (Sp) x2". */
function listedAbilities(companion: Companion, lib: Library): { abilities: CompanionAbility[]; notes: string[] } {
  const abilities: CompanionAbility[] = []
  const notes: string[] = []
  for (const part of (companion.spells ?? '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)) {
    const m = /^(.*?)\s*[x×]\s*(\d+)$/i.exec(part)
    const name = m ? m[1] : part
    const count = m ? Number(m[2]) : 1
    const id = findByName(name, lib.tables.abilities.all)
    const ability = id ? lib.tables.abilities.byId.get(id) : undefined
    if (!ability) {
      notes.push(part)
      continue
    }
    for (let n = 0; n < count; n++) abilities.push({ key: `listed:${ability.id}#${n}`, name: ability.name, ability, from: 'listed' })
  }
  return { abilities, notes }
}

function findByName(name: string, entries: { id: string; name: string }[]): string | undefined {
  const key = nameKey(name)
  return entries.find((e) => nameKey(e.name) === key)?.id
}

/** What a progression row's reward needs the player to pick, if anything. */
export function needsChoice(row: CompanionProgressionRow): boolean {
  return row.reward === 'fightOrShoot' || row.reward === 'skill' || row.reward === 'heroicAbility'
}

/**
 * A companion's stat line with injuries and conditions applied. The sheet
 * had one companion per ranger; the app keeps a list, so this runs per
 * companion.
 */
export function computeCompanion(state: CompanionState, lib: Library, rules: RulesTables): CompanionSheet {
  const warnings: Warning[] = []
  const companion = lib.tables.companions.byId.get(state.companionId)
  const gear = state.gear ?? startingGear(companion, lib)
  const traitList = state.traits ?? withHardship(startingTraits(companion, lib), state.hardy, lib)
  const traits: CompanionTrait[] = traitList.map((t) => ({ name: t.name, trait: t.itemId ? lib.tables.traits.byId.get(t.itemId) : undefined }))
  const slots = companionSlots(state, gear, companion, traits, lib, rules)
  const hardy = traits.some((t) => hasHook(t.trait, 'endureHardship'))
  if (!companion) {
    warnings.push({ code: 'content.missing', message: `Unknown companion "${state.companionId}".` })
    return {
      name: state.name,
      companion,
      stats: {},
      skills: {},
      abilities: [],
      spellNotes: [],
      traits,
      traitList,
      progression: { steps: [], next: undefined },
      gear,
      slots,
      startingSkillOptions: [],
      recruitmentCost: null,
      warnings,
    }
  }
  const stats: Partial<Record<keyof Stats, number | null>> = { ...companion.stats }
  const add = (k: keyof Stats, v: number) => {
    const cur = stats[k]
    if (typeof cur === 'number') stats[k] = cur + v
  }
  for (const [k, v] of Object.entries(state.progression)) add(k as keyof Stats, v ?? 0)

  // --- Progression ---------------------------------------------------------
  const skills = parseCompanionSkills(companion.traitsAndSkills)
  const startingSkillOptions = isAnimal(companion) ? [] : SKILL_KEYS.filter((k) => skills[k] === undefined)
  if (state.startingSkill && startingSkillOptions.includes(state.startingSkill)) skills[state.startingSkill] = STARTING_SKILL_BONUS
  const listed = listedAbilities(companion, lib)
  const abilities: CompanionAbility[] = [...listed.abilities]
  const points = state.progressionPoints ?? 0
  const choices = state.progressionChoices ?? {}
  const rows = [...(rules.companionProgression ?? [])].sort((a, b) => a.points - b.points)
  const steps: ProgressionStep[] = rows.map((row) => {
    const reached = points >= row.points
    const choice = choices[String(row.points)]
    let pending = false
    if (reached) {
      if (row.reward === 'fightOrShoot') {
        if (choice === 'fight' || choice === 'shoot') add(choice, row.amount)
        else pending = true
      } else if (row.reward === 'skill') {
        if (choice && SKILL_SET.has(choice)) {
          const k = choice as SkillKey
          const raised = (skills[k] ?? 0) + row.amount
          skills[k] = row.max === undefined ? raised : Math.min(row.max, raised)
        } else pending = true
      } else if (row.reward === 'heroicAbility') {
        const ability = choice ? lib.tables.abilities.byId.get(choice) : undefined
        if (ability) abilities.push({ key: `progression:${row.points}`, name: ability.name, ability, from: 'progression' })
        else if (choice) warnings.push({ code: 'content.missing', message: `Unknown ability "${choice}".` })
        else pending = true
      } else if (STAT_SET.has(row.reward)) {
        add(row.reward as StatKey, row.amount)
      }
    }
    return { row, reached, choice, pending }
  })
  for (const s of steps.filter((x) => x.pending)) {
    warnings.push({ code: 'companion.progressionChoice', message: `Choose the reward for ${s.row.points} progression points.` })
  }
  warnings.push(...slots.warnings)
  const next = rows.find((r) => r.points > points)?.points
  ;(state.extraAbilities ?? []).forEach((id, n) => {
    const ability = lib.tables.abilities.byId.get(id)
    abilities.push({ key: `added:${id}#${n}`, name: ability?.name ?? 'Unknown ability', ability, from: 'added' })
  })
  // A companion has no build points to buy an open slot with.
  const items = gear.map((g) => (g.itemId ? lib.tables.items.byId.get(g.itemId) : undefined))
  const spellbook = computeSpellbook(items, abilities.map((a) => a.ability), state, false, lib)
  const rings = computeRings(items, state, lib)
  abilities.push(...itemSpells(spellbook, rings).map((a) => ({ ...a, from: 'item' as const })))
  for (const id of state.injuries) {
    const injury = lib.tables.injuries.byId.get(id)
    for (const hook of injury?.hooks ?? []) {
      for (const [k, v] of Object.entries(rules.injuryEffects[hook] ?? {})) add(k as keyof Stats, v ?? 0)
    }
  }
  if (state.poisoned) {
    for (const [k, v] of Object.entries(rules.conditions.poisoned ?? {})) add(k as keyof Stats, v ?? 0)
    warnings.push({ code: 'condition.poisoned', message: POISON_NOTE })
  }
  if (state.diseased) {
    for (const [k, v] of Object.entries(rules.conditions.companionDiseased)) add(k as keyof Stats, v ?? 0)
  }
  if (state.badlyWounded) {
    for (const [k, v] of Object.entries(rules.conditions.badlyWounded)) add(k as keyof Stats, v ?? 0)
  }
  if (state.hunger > 0) {
    const per = hardy ? rules.conditions.hungerHealthPerLevelHardy : rules.conditions.hungerHealthPerLevel
    add('health', -state.hunger * per)
  }
  return {
    name: state.name,
    companion,
    stats,
    skills,
    abilities,
    spellNotes: listed.notes,
    traits,
    traitList,
    progression: { steps, next },
    gear,
    slots,
    spellbook,
    rings,
    startingSkillOptions,
    recruitmentCost: companion.recruitmentCost,
    warnings,
  }
}

export interface CompanionBudget {
  spent: number
  remaining: number
  count: number
  warnings: Warning[]
}

/** Recruitment points spent on companions against the ranger's total and limit. */
export function companionBudget(
  companions: CompanionSheet[],
  totalRecruitmentPoints: number,
  maxCompanions: number,
): CompanionBudget {
  const spent = companions.reduce((s, c) => s + (c.recruitmentCost ?? 0), 0)
  const remaining = Math.round((totalRecruitmentPoints - spent) * 100) / 100
  const warnings: Warning[] = []
  if (remaining < 0) {
    warnings.push({ code: 'companions.overspent', message: `Companions cost ${-remaining} RP more than the ranger has.` })
  }
  if (companions.length > maxCompanions) {
    warnings.push({
      code: 'companions.tooMany',
      message: `${companions.length} companions, but this party size allows ${maxCompanions}.`,
    })
  }
  return { spent, remaining, count: companions.length, warnings }
}

/** Older records kept hardship as a flag: carry it over as the matching trait. */
function withHardship(traits: CompanionGear[], hardy: boolean, lib: Library): CompanionGear[] {
  if (!hardy) return traits
  const t = lib.tables.traits.all.find((x) => hasHook(x, 'endureHardship'))
  if (!t || traits.some((x) => x.itemId === t.id)) return traits
  return [...traits, { name: t.name, itemId: t.id }]
}
