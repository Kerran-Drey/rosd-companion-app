import type { Library } from '../content/library.ts'
import { hasHook } from '../content/library.ts'
import type { HookId } from '../content/hooks.ts'
import type { Ability, Injury, Item, Limitation, RangerClass, Trait } from '../content/schema.ts'
import { computeRecruitment, type RecruitmentResult } from './recruitment.ts'
import type { LevelBonus, RulesTables, StatDelta } from './rules.ts'
import { computeSlots, type SlotResult } from './slots.ts'
import { computeRings, computeSpellbook, type SpellRings, type Spellbook, type SpellbookChoices } from './spellbook.ts'
import {
  IMPROVABLE_STATS,
  SKILL_KEYS,
  SKILL_LABELS,
  STAT_LABELS,
  type ImprovableStat,
  type SkillKey,
  type Skills,
  type Stats,
  type Warning,
  zeroSkills,
} from './types.ts'
import { bonusForLevel, levelForXp, xpForLevel, xpProgress, type XpProgress } from './xp.ts'

export type LevelChoice =
  | { kind: 'skills'; skills: Partial<Skills> }
  | { kind: 'stats'; stat: ImprovableStat }
  | { kind: 'recruitment' }
  | { kind: 'heroic'; abilityId: string }
  | { kind: 'trait'; traitId: string }
  | { kind: 'buyOffLimitation'; limitationId: string }
  | { kind: 'none' }

export interface RangerConditions {
  /** One action per activation; no stat change. Lasts until healed or the scenario ends. */
  poisoned: boolean
  /** Stat penalties from the rules tables for the whole scenario. */
  diseased: boolean
  badlyWounded: boolean
  /** Hunger level, 0 when fed. */
  hunger: number
}

/** Everything the player chooses. All content is referenced by id. */
export interface RangerBuild extends SpellbookChoices {
  name: string
  startingLevel: number
  classId?: string
  statBuildPoints: Partial<Record<ImprovableStat, number>>
  /** Skill points bought at creation; each build point buys a fixed number. */
  skillPoints: Partial<Skills>
  /** Heroic abilities and spells bought at creation. */
  abilityIds: string[]
  /** Traits picked at creation. Class traits are added automatically. */
  traitIds: string[]
  limitationIds: string[]
  recruitmentBuildPoints: number
  /** Item ids in slot order. */
  items: string[]
  favouredWeaponId?: string
  favouredEquipmentId?: string
  knivesInBelt: number
  scrollsInBag: number
  /** The spellbook caster trait's open spell slot was bought. */
  spellbookOpenSlot?: boolean
  /** Permanent injury ids; an injury taken twice is listed twice. */
  injuries: string[]
  conditions: RangerConditions
  /** levels[0] is the choice made on reaching level 1. */
  levels: LevelChoice[]
}

export interface RangerContext {
  players: number
  /** XP earned in the campaign: the party's starting XP plus scenario XP. */
  campaignXp: number
}

export interface BuildPointBreakdown {
  budget: number
  stats: number
  skills: number
  abilities: number
  traits: number
  limitationRefund: number
  recruitment: number
  remaining: number
}

/** A class's innate ability, with the full entry when the library has it. */
export interface ClassAbility {
  name: string
  description?: string
  ability?: Ability
}

export interface DamageModifiers {
  fight: number
  shoot: number
}

export interface RangerSheet {
  name: string
  className?: string
  xp: XpProgress
  level: number
  buildPoints: BuildPointBreakdown
  /** Stats after build points and level-ups, before gear. The levelling caps apply to these. */
  levelledStats: Stats
  /** Stats after level-ups and gear, before injuries and conditions. */
  baseStats: Stats
  /** Stats to play with. */
  stats: Stats
  damage: DamageModifiers
  skills: Skills
  abilities: Ability[]
  traits: Trait[]
  limitations: Limitation[]
  boughtOffLimitations: Limitation[]
  /** Innate spells and abilities the class grants. */
  classAbilities: ClassAbility[]
  /** Ids of the traits that come with the class. */
  classTraitIds: string[]
  items: Item[]
  slots: SlotResult
  /** Missing when none is carried. */
  spellbook?: Spellbook
  rings?: SpellRings
  recruitment: RecruitmentResult
  baseRecruitmentPoints: number
  warnings: Warning[]
}

function emptyStats(): Stats {
  return { move: 0, fight: 0, shoot: 0, armour: 0, will: 0, health: 0 }
}

function addDelta(target: Stats, delta: StatDelta | undefined, sign = 1): void {
  if (!delta) return
  for (const [k, v] of Object.entries(delta)) {
    target[k as keyof Stats] += sign * (v ?? 0)
  }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function lookup<T>(index: Map<string, T>, ids: string[], kind: string, warnings: Warning[]): T[] {
  const out: T[] = []
  for (const id of ids) {
    const e = index.get(id)
    if (e) out.push(e)
    else warnings.push({ code: 'content.missing', message: `Unknown ${kind} "${id}". Import the book it comes from.` })
  }
  return out
}

/** What poison does at the table: the game rule in the app's own words. */
export const POISON_NOTE = 'Poisoned: at most one action per activation, until healed back to starting Health or the scenario ends.'

/** Stat effect of disease. Older rules files only have the combined entry. */
export function diseaseEffect(rules: RulesTables): StatDelta {
  return rules.conditions.diseased ?? rules.conditions.poisonedOrDiseased ?? {}
}

/** Build points for a spellbook caster's open spell slot, on top of the trait. */
export const OPEN_SLOT_COST = 1

const ALTERNATIVES: Record<LevelBonus, LevelChoice['kind'][]> = {
  skills: ['skills', 'buyOffLimitation'],
  stats: ['stats', 'trait', 'buyOffLimitation'],
  recruitment: ['recruitment', 'buyOffLimitation'],
  heroic: ['heroic', 'trait', 'buyOffLimitation'],
}

/** The choices a level offers: its bonus first, then the alternatives. */
export function levelOptions(level: number, rules: RulesTables): { bonus: LevelBonus; kinds: LevelChoice['kind'][] } {
  const bonus = bonusForLevel(level, rules)
  return { bonus, kinds: ALTERNATIVES[bonus] }
}

/**
 * The ranger's current stats (before gear) and skills without what was chosen
 * at `level`, so that the choice can show what it raises them from.
 */
export function withoutLevel(level: number, build: RangerBuild, sheet: RangerSheet): { stats: Stats; skills: Skills } {
  const stats = { ...sheet.levelledStats }
  const skills = { ...sheet.skills }
  // A choice for a level not yet reached is not in the sheet.
  const choice = level <= sheet.level ? build.levels[level - 1] : undefined
  if (choice?.kind === 'stats') stats[choice.stat] -= 1
  if (choice?.kind === 'skills') for (const k of SKILL_KEYS) skills[k] -= choice.skills[k] ?? 0
  return { stats, skills }
}

/** Combine a build with content and rules into a playable ranger sheet. */
export function computeRanger(build: RangerBuild, ctx: RangerContext, lib: Library, rules: RulesTables): RangerSheet {
  const warnings: Warning[] = []
  const c = rules.creation
  const t = lib.tables

  const cls: RangerClass | undefined = build.classId ? t.classes.byId.get(build.classId) : undefined
  if (build.classId && !cls) {
    warnings.push({ code: 'content.missing', message: `Unknown class "${build.classId}".` })
  }

  const xp = Math.max(0, ctx.campaignXp) + xpForLevel(build.startingLevel, rules)
  const level = levelForXp(xp, rules)
  const classTraits: Trait[] = []
  for (const f of cls?.traits ?? []) {
    const tr = (f.ref && t.traits.byId.get(f.ref)) || t.traits.byHash.get(f.nameHash)
    if (tr) classTraits.push(tr)
  }

  // --- Build points -------------------------------------------------------
  const budget = cls?.buildPoints ?? c.buildPoints

  const statBp = sum(IMPROVABLE_STATS.map((s) => build.statBuildPoints[s] ?? 0))
  if (statBp > c.maxStatBuildPoints) {
    warnings.push({ code: 'stats.tooManyBp', message: `Only ${c.maxStatBuildPoints} build points can go into stats.` })
  }
  for (const s of IMPROVABLE_STATS) {
    if ((build.statBuildPoints[s] ?? 0) > c.maxBuildPointsPerStat) {
      warnings.push({
        code: 'stats.perStat',
        message: `${STAT_LABELS[s]} can take at most ${c.maxBuildPointsPerStat} build point at creation.`,
      })
    }
  }

  const skillPointTotal = sum(SKILL_KEYS.map((k) => build.skillPoints[k] ?? 0))
  const skillBp = skillPointTotal / c.skillPointsPerBuildPoint
  const skillBpWhole = Math.ceil(skillBp)
  if (!Number.isInteger(skillBp)) {
    warnings.push({
      code: 'skills.partialBp',
      message: `Skill points come in sets of ${c.skillPointsPerBuildPoint} per build point; ${skillPointTotal} points were spent.`,
    })
  }
  for (const k of SKILL_KEYS) {
    if ((build.skillPoints[k] ?? 0) > skillBpWhole) {
      warnings.push({
        code: 'skills.perSkill',
        message: `Each build point raises ${c.skillPointsPerBuildPoint} different skills by 1, so ${SKILL_LABELS[k]} can be at most +${skillBpWhole}.`,
      })
    }
  }

  const boughtAbilities = lookup(t.abilities.byId, build.abilityIds, 'heroic ability or spell', warnings)
  const abilityBp = build.abilityIds.length * c.heroicCost
  if (abilityBp > c.maxHeroicBuildPoints) {
    warnings.push({
      code: 'abilities.tooManyBp',
      message: `Only ${c.maxHeroicBuildPoints} build points can go into heroic abilities and spells.`,
    })
  }

  const chosenTraits = lookup(t.traits.byId, build.traitIds, 'trait', warnings)
  const reachedTraits = build.levels.slice(0, level).map((l) => (l?.kind === 'trait' ? t.traits.byId.get(l.traitId) : undefined))
  const openSlot = !!build.spellbookOpenSlot && [...classTraits, ...chosenTraits, ...reachedTraits].some((tr) => hasHook(tr, 'spellbookCaster'))
  const traitBp = sum(chosenTraits.map((tr) => tr.buildPoints)) + (openSlot ? OPEN_SLOT_COST : 0)
  if (traitBp > c.maxTraitBuildPoints) {
    warnings.push({ code: 'traits.tooManyBp', message: `Only ${c.maxTraitBuildPoints} build points can go into traits.` })
  }

  const chosenLimitations = lookup(t.limitations.byId, build.limitationIds, 'limitation', warnings)
  const majors = chosenLimitations.filter((l) => l.severity === 'major').length
  if (majors > c.maxMajorLimitations || chosenLimitations.length > c.maxLimitations) {
    warnings.push({
      code: 'limitations.tooMany',
      message: `Take at most ${c.maxMajorLimitations} major limitation and ${c.maxLimitations} limitations in total.`,
    })
  }
  const limitationRefund = sum(chosenLimitations.map((l) => l.refund))

  if (build.recruitmentBuildPoints > c.maxRecruitmentBuildPoints) {
    warnings.push({
      code: 'recruitment.tooManyBp',
      message: `Only ${c.maxRecruitmentBuildPoints} build points can go into recruitment points.`,
    })
  }
  const recruitmentBp = build.recruitmentBuildPoints

  const remaining = budget - statBp - skillBp - abilityBp - traitBp + limitationRefund - recruitmentBp
  if (remaining < 0) {
    warnings.push({ code: 'bp.overspent', message: `${-remaining} build points over budget.` })
  } else if (remaining > 0) {
    warnings.push({ code: 'bp.unspent', message: `${remaining} build points left to spend.` })
  }

  // --- XP and level -------------------------------------------------------
  const progress = xpProgress(xp, rules)

  // --- Level-ups ----------------------------------------------------------
  const levelStats = emptyStats()
  const levelSkills = zeroSkills()
  let recruitmentLevels = 0
  const levelAbilityIds: string[] = []
  const levelTraitIds: string[] = []
  const boughtOffIds: string[] = []
  const lv = rules.levelling

  for (let l = 1; l <= level; l++) {
    const choice = build.levels[l - 1]
    const bonus = bonusForLevel(l, rules)
    if (!choice || choice.kind === 'none') {
      warnings.push({ code: 'level.unchosen', message: `Level ${l}: choose the ${bonus} bonus or an alternative.` })
      continue
    }
    if (!ALTERNATIVES[bonus].includes(choice.kind)) {
      warnings.push({
        code: 'level.wrongBonus',
        message: `Level ${l} gives the ${bonus} bonus; "${choice.kind}" is not one of its options.`,
      })
    }
    switch (choice.kind) {
      case 'skills': {
        const total = sum(SKILL_KEYS.map((k) => choice.skills[k] ?? 0))
        if (total > lv.skillPointsPerLevel) {
          warnings.push({ code: 'level.skillsTotal', message: `Level ${l}: at most +${lv.skillPointsPerLevel} skill points.` })
        }
        for (const k of SKILL_KEYS) {
          const v = choice.skills[k] ?? 0
          if (v > lv.maxSkillIncreasePerLevel) {
            warnings.push({
              code: 'level.skillsPerSkill',
              message: `Level ${l}: ${SKILL_LABELS[k]} can rise by at most +${lv.maxSkillIncreasePerLevel}.`,
            })
          }
          levelSkills[k] += v
        }
        break
      }
      case 'stats':
        levelStats[choice.stat] += 1
        break
      case 'recruitment':
        recruitmentLevels += 1
        break
      case 'heroic':
        levelAbilityIds.push(choice.abilityId)
        break
      case 'trait':
        levelTraitIds.push(choice.traitId)
        break
      case 'buyOffLimitation':
        boughtOffIds.push(choice.limitationId)
        break
    }
  }
  if (build.levels.length > level) {
    const extra = build.levels.slice(level).filter((ch) => ch && ch.kind !== 'none').length
    if (extra > 0) {
      warnings.push({ code: 'level.ahead', message: `${extra} level choices are recorded for levels not yet reached.` })
    }
  }

  // --- Traits and limitations ---------------------------------------------
  const levelTraits = lookup(t.traits.byId, levelTraitIds, 'trait', warnings)
  const classTraitIds = new Set(classTraits.map((tr) => tr.id))
  for (const tr of [...chosenTraits, ...levelTraits]) {
    if (lib.classOnlyTraits.has(tr.id) && !classTraitIds.has(tr.id)) {
      warnings.push({ code: 'traits.classOnly', message: `${tr.name} is a class trait and only comes with its class.` })
    }
  }
  const traits = dedupe([...classTraits, ...chosenTraits, ...levelTraits])
  const traitActive = (hook: HookId) => traits.some((tr) => hasHook(tr, hook))

  const classLimitations: Limitation[] = []
  for (const f of cls?.limitations ?? []) {
    const lim = (f.ref && t.limitations.byId.get(f.ref)) || t.limitations.byHash.get(f.nameHash)
    if (lim) classLimitations.push(lim)
  }
  const boughtOff = lookup(t.limitations.byId, boughtOffIds, 'limitation', warnings)
  const boughtOffSet = new Set(boughtOff.map((l) => l.id))
  const limitations = dedupe([...classLimitations, ...chosenLimitations]).filter((l) => !boughtOffSet.has(l.id))

  const classAbilities: ClassAbility[] = (cls?.innate ?? []).map((f) => {
    const ability = (f.ref && t.abilities.byId.get(f.ref)) || t.abilities.byHash.get(f.nameHash)
    return { name: ability?.name ?? f.name, description: ability?.description ?? f.description, ability }
  })

  const levelAbilities = lookup(t.abilities.byId, levelAbilityIds, 'heroic ability or spell', warnings)
  const abilities = [...boughtAbilities, ...levelAbilities]

  // --- Stats --------------------------------------------------------------
  const base = cls?.stats ?? c.baseStats
  const baseStats: Stats = { ...base }
  for (const s of IMPROVABLE_STATS) {
    baseStats[s] += (build.statBuildPoints[s] ?? 0) * c.statIncreasePerBuildPoint + levelStats[s]
  }
  for (const s of IMPROVABLE_STATS) {
    const cap = lv.statCaps[s]
    if (cap !== undefined && levelStats[s] > 0 && baseStats[s] > cap) {
      warnings.push({ code: 'stats.cap', message: `${STAT_LABELS[s]} is above its levelling cap of ${cap}.` })
    }
  }

  const levelledStats: Stats = { ...baseStats }

  const items = lookup(t.items.byId, build.items, 'item', warnings)
  const damage: DamageModifiers = { fight: 0, shoot: 0 }
  const seenEffectHooks = new Set<string>()
  for (const item of items) {
    for (const hook of item.hooks) {
      const effect = rules.itemEffects[hook]
      if (!effect || seenEffectHooks.has(hook)) continue
      seenEffectHooks.add(hook)
      baseStats.armour += effect.armour ?? 0
      const movePenaltyWaived = hook === 'heavyArmour' && traitActive('heavyArmourProficient')
      if (!movePenaltyWaived) baseStats.move += effect.move ?? 0
      damage.fight += effect.fightDamage ?? 0
      damage.shoot += effect.shootDamage ?? 0
    }
  }
  if (traitActive('twoWeaponFighter')) {
    const handWeapons = items.filter((i) => hasHook(i, 'handWeapon')).length
    const daggers = items.filter((i) => hasHook(i, 'dagger')).length
    if (handWeapons >= 2 || (handWeapons >= 1 && daggers >= 1)) damage.fight += rules.twoWeaponFighterDamage
  }

  const stats: Stats = { ...baseStats }
  const injuries: Injury[] = lookup(t.injuries.byId, build.injuries, 'injury', warnings)
  for (const injury of injuries) {
    for (const hook of injury.hooks) addDelta(stats, rules.injuryEffects[hook])
  }
  const cond = build.conditions
  if (cond.poisoned) {
    addDelta(stats, rules.conditions.poisoned)
    warnings.push({ code: 'condition.poisoned', message: POISON_NOTE })
  }
  if (cond.diseased) addDelta(stats, diseaseEffect(rules))
  if (cond.badlyWounded) addDelta(stats, rules.conditions.badlyWounded)
  if (cond.hunger > 0) {
    const per = traitActive('endureHardship')
      ? rules.conditions.hungerHealthPerLevelHardy
      : rules.conditions.hungerHealthPerLevel
    stats.health -= cond.hunger * per
  }

  // --- Skills -------------------------------------------------------------
  const skills = zeroSkills()
  for (const k of SKILL_KEYS) {
    skills[k] = (build.skillPoints[k] ?? 0) + (cls?.skills[k] ?? 0) + levelSkills[k]
  }
  for (const tr of traits) {
    for (const hook of tr.hooks) {
      const bonus = rules.traitSkillBonuses[hook]
      if (!bonus) continue
      for (const [k, v] of Object.entries(bonus)) skills[k as SkillKey] += v ?? 0
    }
  }

  // --- Recruitment --------------------------------------------------------
  const baseRecruitmentPoints = (cls?.recruitmentPoints ?? c.baseRecruitmentPoints) + recruitmentLevels * lv.recruitmentPointsPerLevel
  const recruitment = computeRecruitment(
    {
      players: ctx.players,
      baseRecruitmentPoints,
      buildPoints: recruitmentBp,
      leadership: skills.leadership,
    },
    rules,
  )
  warnings.push(...recruitment.warnings)

  // --- Item slots ---------------------------------------------------------
  const carried = build.items.map((id) => t.items.byId.get(id))
  const slots = computeSlots(
    {
      items: carried,
      traits,
      favouredWeaponId: build.favouredWeaponId,
      favouredEquipmentId: build.favouredEquipmentId,
      knivesInBelt: build.knivesInBelt,
      scrollsInBag: build.scrollsInBag,
    },
    rules,
  )
  warnings.push(...slots.warnings)

  return {
    name: build.name,
    className: cls?.name,
    xp: progress,
    level,
    buildPoints: {
      budget,
      stats: statBp,
      skills: skillBp,
      abilities: abilityBp,
      traits: traitBp,
      limitationRefund,
      recruitment: recruitmentBp,
      remaining,
    },
    levelledStats,
    baseStats,
    stats,
    damage,
    skills,
    abilities,
    traits,
    limitations,
    boughtOffLimitations: boughtOff,
    classAbilities,
    classTraitIds: classTraits.map((tr) => tr.id),
    items,
    slots,
    spellbook: computeSpellbook(items, [...classAbilities.map((a) => a.ability), ...abilities], build, openSlot, lib),
    rings: computeRings(carried, build, lib),
    recruitment,
    baseRecruitmentPoints,
    warnings,
  }
}

function dedupe<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>()
  return xs.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
}

export function emptyBuild(name = ''): RangerBuild {
  return {
    name,
    startingLevel: 0,
    statBuildPoints: {},
    skillPoints: {},
    abilityIds: [],
    traitIds: [],
    limitationIds: [],
    recruitmentBuildPoints: 0,
    items: [],
    knivesInBelt: 0,
    scrollsInBag: 0,
    injuries: [],
    conditions: { poisoned: false, diseased: false, badlyWounded: false, hunger: 0 },
    levels: [],
  }
}

/** Format a stat with its damage modifier the way the sheet did, e.g. "4 (+2d)". */
export function formatWithDamage(value: number, damage: number): string {
  if (!damage) return String(value)
  return `${value} (${damage > 0 ? '+' : ''}${damage}d)`
}
