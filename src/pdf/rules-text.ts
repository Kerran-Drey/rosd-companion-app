import type { Injury, Item, Trait } from '../content/schema.ts'
import { progressionFromRows } from '../engine/progression-import.ts'
import type { LevelBonus, RulesPatch, RulesTables, StatDelta } from '../engine/rules.ts'
import { IMPROVABLE_STATS, STAT_LABELS } from '../engine/types.ts'
import type { Book, PageLayout, TableRow } from './flow.ts'
import type { StatLine } from './stat-blocks.ts'

/**
 * Reads the numbers of the rules tables out of the rulebook's sentences and
 * tables. Only the shape of the sentence is in the code; every number comes
 * from the player's book. A number that is not found is reported.
 */

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, once: 1, twice: 2,
}

/** "3", "+3", "eight", "1⁄2". */
export function readNumber(s: string | undefined): number | undefined {
  if (!s) return undefined
  const t = s.toLowerCase().replace(/[\u2212\u2013]/g, '-').trim()
  if (/^(1[\u2044/]2|\u00bd)$/.test(t)) return 0.5
  if (t in WORDS) return WORDS[t]
  const n = Number(t)
  return t !== '' && Number.isFinite(n) ? n : undefined
}

const N = '([+\\-\\u2212\\u2013]?\\d+(?:\\.\\d+)?(?:\\u20442)?|one|two|three|four|five|six|seven|eight|nine|ten|once|twice)'

/** The first number captured by a pattern, where # stands for a number. */
export function findNumber(text: string | undefined, pattern: string): number | undefined {
  const m = new RegExp(pattern.replace(/#/g, N), 'i').exec(text ?? '')
  return readNumber(m?.slice(1).find((g) => g !== undefined))
}

/** Bands such as "1–5 100", with the last level of each band taken from its range. */
function xpBands(book: Book, rows: TableRow[]) {
  const first = rows[0]
  if (!first) return []
  const page = book.pages.find((p) => p.bookPage === first.bookPage)
  return rows.flatMap((r, i) => {
    const range = page?.segments.map((s) => /^(\d+)[\u2013-](\d+)$/.exec(s.text)).find((m) => m && Number(m[1]) === r.from)
    const toLevel = range ? Number(range[2]) : (rows[i + 1]?.from ?? r.from + 1) - 1
    const cost = Number(r.text)
    return cost > 0 ? [{ fromLevel: r.from, toLevel, cost }] : []
  })
}

const BONUS_WORDS: [RegExp, LevelBonus][] = [
  [/skills/i, 'skills'],
  [/stats/i, 'stats'],
  [/recruitment/i, 'recruitment'],
  [/heroic/i, 'heroic'],
]

/** The level bonus table repeats every few levels: "1, 5, 9, …" next to each bonus. */
function bonusCycle(page: PageLayout | undefined): LevelBonus[] {
  if (!page) return []
  const starts = page.segments.flatMap((s) => {
    const m = /^(\d+), (\d+), \d+/.exec(s.text)
    return m ? [{ s, first: Number(m[1]), step: Number(m[2]) - Number(m[1]) }] : []
  })
  if (!starts.length) return []
  const right = Math.max(...starts.map((x) => x.s.x)) + 100
  const cells = page.segments.filter((c) => c.x < right + 100 && c.y < starts[0].s.y + 20 && c.y > starts.at(-1)!.s.y - 20)
  const order = starts
    .sort((a, b) => a.first - b.first)
    .flatMap(({ s }) => {
      const near = cells.filter((c) => Math.abs(c.y - s.y) <= 16).sort((a, b) => Math.abs(a.y - s.y) - Math.abs(b.y - s.y))
      const text = near.map((c) => c.text.replace(/^[\d, ]+etc\./, '')).join(' ')
      const bonus = BONUS_WORDS.find(([re]) => re.test(text))
      return bonus ? [bonus[1]] : []
    })
  return order.length === starts[0].step && new Set(order).size === order.length ? order : []
}

/** Rows such as "2 = (BRP x 0.5) -10 3". */
function playerRows(book: Book) {
  for (const page of book.pages) {
    const rows = page.segments.flatMap((s) => {
      const m = /^= ?\(?BRP(?: ?x ?([\d.]+))?\)?(?: ?([+-] ?\d+))?$/.exec(s.text.replace(/[\u2212\u2013]/g, '-').replace(/\u00d7/g, 'x'))
      if (!m) return []
      const row = page.segments.filter((o) => o !== s && Math.abs(o.y - s.y) <= 3 && /^\d+$/.test(o.text))
      const players = row.find((o) => o.right < s.x)
      const max = row.find((o) => o.x > s.right)
      if (!players || !max) return []
      return [
        {
          players: Number(players.text),
          multiplier: Number(m[1] ?? 1),
          // "-0" is a plain zero.
          flat: Number((m[2] ?? '0').replace(' ', '')) || 0,
          maxCompanions: Number(max.text),
        },
      ]
    })
    if (rows.length >= 2) return rows
  }
  return []
}

/** Changes to an item carrier's stats, from the item's own description. */
function itemEffect(text: string) {
  const effect: { armour?: number; move?: number; fightDamage?: number; shootDamage?: number } = {}
  effect.armour = findNumber(text, '# to its Armour')
  effect.move = findNumber(text, '# to its Move')
  effect.fightDamage = findNumber(text, '# damage modifier')
  return Object.fromEntries(Object.entries(effect).filter(([, v]) => v !== undefined)) as typeof effect
}

/** The stat penalty in an injury's description. */
function injuryEffect(text: string): StatDelta {
  for (const k of IMPROVABLE_STATS) {
    // The book misspells Health in one place.
    const label = k === 'health' ? 'Heal?th' : STAT_LABELS[k]
    const v = findNumber(text, `([+-][\\d.]+)(?: penalty)?(?: to its)? ${label}\\b`)
    if (v !== undefined) return { [k]: v }
  }
  return {}
}

export interface CoreRulesInput {
  book: Book
  sections: Record<string, string>
  baseStats: Partial<StatLine> | undefined
  xpRows: TableRow[]
  bonusPage: PageLayout | undefined
  progressionRows: TableRow[]
  items: Item[]
  injuries: Injury[]
}

/** Build the rules tables. Missing numbers are named in `missing`, and taken from `fallback` when there is one. */
export function readCoreRules(input: CoreRulesInput, source: string, fallback: RulesTables | undefined) {
  const { sections: t } = input
  const missing: string[] = []
  const need = <T>(label: string, value: T | undefined, old: T | undefined): T => {
    if (value !== undefined) return value
    missing.push(label)
    return old as T
  }
  const list = <T>(label: string, value: T[], old: T[] | undefined): T[] => need(label, value.length ? value : undefined, old)
  const c = fallback?.creation
  const l = fallback?.levelling
  const base = input.baseStats
  const complete = base && Object.values(base).every((v) => v !== null) ? (base as RulesTables['creation']['baseStats']) : undefined

  const itemEffects: RulesTables['itemEffects'] = {}
  for (const item of input.items.filter((i) => i.kind === 'basic')) {
    for (const hook of item.hooks) {
      // A dagger's own damage only applies when it is the weapon in use.
      if (hook === 'dagger' || hook === 'throwingKnife') continue
      const e = itemEffect(item.description ?? '')
      if (hook === 'crossbow' && e.fightDamage !== undefined) {
        e.shootDamage = e.fightDamage
        delete e.fightDamage
      }
      if (Object.keys(e).length) itemEffects[hook] = e
    }
  }
  const firstIsFree = (hook: string) =>
    input.items.some((i) => i.hooks.includes(hook) && /first [^.]*does not take up/i.test(i.description ?? ''))
  const injuryEffects: RulesTables['injuryEffects'] = {}
  for (const injury of input.injuries) {
    for (const hook of injury.hooks) injuryEffects[hook] = injuryEffect(injury.description ?? '')
  }

  const capsText = /maximum shown[^:]*:(.*)/i.exec(t.levels)?.[1]
  const statCaps = Object.fromEntries(
    IMPROVABLE_STATS.flatMap((k) => {
      const v = findNumber(capsText, `${STAT_LABELS[k]} \\(#\\)`)
      return v === undefined ? [] : [[k, v]]
    }),
  )
  const health = findNumber(t.disease, 'game at # ?Health')
  const rolls = findNumber(t.disease, '# to all rolls')
  const diseased: StatDelta | undefined =
    health !== undefined && rolls !== undefined ? { fight: rolls, shoot: rolls, will: rolls, health } : undefined
  const wounded = findNumber(t.injury, 'next game at # Health')
  const hunger = findNumber(t.hunger, 'next scenario at # Health')

  const rules: RulesTables = {
    source,
    creation: {
      buildPoints: need('build points', findNumber(t.build, 'starts with # Build Points'), c?.buildPoints),
      baseStats: need('base stat-line', complete, c?.baseStats),
      maxStatBuildPoints: need('build points for stats', findNumber(t.stats, 'up to # of your Build Points'), c?.maxStatBuildPoints),
      maxBuildPointsPerStat: need('increases per stat', findNumber(t.stats, 'each Stat #'), c?.maxBuildPointsPerStat),
      statIncreasePerBuildPoint: need('stat increase per build point', findNumber(t.stats, 'any one Stat[^.]* by #'), c?.statIncreasePerBuildPoint),
      skillPointsPerBuildPoint: need('skills per build point', findNumber(t.skills, 'increase # different Skills'), c?.skillPointsPerBuildPoint),
      maxHeroicBuildPoints: need('build points for heroic abilities', findNumber(t.heroic, 'up to # Build Points'), c?.maxHeroicBuildPoints),
      heroicCost: need('heroic ability cost', findNumber(t.heroic, '# Build Points? each'), c?.heroicCost),
      // The main rulebook has no traits or limitations: a supplement adds these, or the player has them already.
      maxTraitBuildPoints: c?.maxTraitBuildPoints ?? 0,
      limitationRefund: c?.limitationRefund ?? { major: 0, minor: 0 },
      maxMajorLimitations: c?.maxMajorLimitations ?? 0,
      maxLimitations: c?.maxLimitations ?? 0,
      baseRecruitmentPoints: need('recruitment points', findNumber(t.recruitment, 'start with # '), c?.baseRecruitmentPoints),
      recruitmentPointsPerBuildPoint: need('recruitment points per build point', findNumber(t.recruitment, 'Points? by #'), c?.recruitmentPointsPerBuildPoint),
      maxRecruitmentBuildPoints: need('build points for recruitment', findNumber(t.recruitment, 'up to # Build Points'), c?.maxRecruitmentBuildPoints),
    },
    levelling: {
      xpBands: list('experience costs', xpBands(input.book, input.xpRows), l?.xpBands),
      bonusCycle: list('level bonuses', bonusCycle(input.bonusPage), l?.bonusCycle),
      skillPointsPerLevel: need('skill points per level', findNumber(t.levels, 'Skills by a total of #'), l?.skillPointsPerLevel),
      maxSkillIncreasePerLevel: need('skill increase per level', findNumber(t.levels, 'any one Skill is #'), l?.maxSkillIncreasePerLevel),
      recruitmentPointsPerLevel: need('recruitment points per level', findNumber(t.levels, 'adds # to his Base'), l?.recruitmentPointsPerLevel),
      statCaps: need('stat maximums', Object.keys(statCaps).length === IMPROVABLE_STATS.length ? statCaps : undefined, l?.statCaps),
    },
    recruitment: { byPlayers: list('recruitment by number of players', playerRows(input.book), fallback?.recruitment.byPlayers) },
    itemSlots: {
      baseSlots: need('item slots', findNumber(t.gear, '# .?item slots'), fallback?.itemSlots.baseSlots),
      // The book sets no other limits: gear and traits change the number of slots freely.
      minSlots: 0,
      maxSlots: 99,
      firstThrowingKnifeFree: firstIsFree('throwingKnife'),
      firstDaggerFree: firstIsFree('dagger'),
      throwingKnivesPerSlotForMaster: fallback?.itemSlots.throwingKnivesPerSlotForMaster ?? 1,
      scrollsPerSlotForScrollmaster: fallback?.itemSlots.scrollsPerSlotForScrollmaster ?? 1,
    },
    itemEffects,
    twoWeaponFighterDamage: fallback?.twoWeaponFighterDamage ?? 0,
    injuryEffects,
    traitSkillBonuses: fallback?.traitSkillBonuses ?? {},
    companionProgression: list(
      'companion progression',
      progressionFromRows(input.progressionRows.map((r) => [String(r.from), r.text])),
      fallback?.companionProgression,
    ),
    conditions: {
      diseased: need('disease', diseased, fallback?.conditions.diseased ?? fallback?.conditions.poisonedOrDiseased),
      companionDiseased: diseased ?? fallback?.conditions.companionDiseased ?? {},
      badlyWounded: need('badly wounded', wounded === undefined ? undefined : { health: wounded }, fallback?.conditions.badlyWounded),
      hungerHealthPerLevel: need('hunger', hunger === undefined ? undefined : Math.abs(hunger), fallback?.conditions.hungerHealthPerLevel),
      hungerHealthPerLevelHardy: fallback?.conditions.hungerHealthPerLevelHardy ?? Math.abs(hunger ?? 0),
    },
  }
  return { rules, missing }
}

/** Numbers that the supplement with traits and limitations adds. */
export function readOptionRules(traitIntro: string, limitationIntro: string, traits: Trait[]) {
  const missing: string[] = []
  const need = (label: string, v: number | undefined) => {
    if (v === undefined) missing.push(label)
    return v
  }
  const text = (hook: string) => traits.find((t) => t.hooks.includes(hook))?.description
  const major = need('major limitation refund', /gain an extra Build Point/i.test(limitationIntro) ? 1 : undefined)
  const minor = need('minor limitation refund', findNumber(limitationIntro, 'additional # ?Build Point'))
  const inspirational = need('leadership bonus', findNumber(text('inspirational'), '# Leadership'))
  const patch: RulesPatch = {
    creation: defined({
      maxTraitBuildPoints: need('build points for traits', findNumber(traitIntro, 'up to # Build Points')),
      limitationRefund: major === undefined || minor === undefined ? undefined : { major, minor },
      maxMajorLimitations: need('major limitations', findNumber(limitationIntro, 'select # major limitation')),
      maxLimitations: need('limitations', findNumber(limitationIntro, 'or # minor limitations')),
    }),
    itemSlots: defined({
      throwingKnivesPerSlotForMaster: need('throwing knives per slot', findNumber(text('throwingKnifeMaster'), '# throwing knives')),
      scrollsPerSlotForScrollmaster: need('scrolls per slot', findNumber(text('scrollmaster'), '# scrolls')),
    }),
    twoWeaponFighterDamage: need('two-weapon damage', findNumber(text('twoWeaponFighter'), '# damage')),
    traitSkillBonuses: inspirational === undefined ? {} : { inspirational: { leadership: inspirational } },
    conditions: defined({
      hungerHealthPerLevelHardy: abs(need('hunger with hardship', findNumber(text('endureHardship'), 'only suffers a # penalty'))),
    }),
  }
  return { patch, missing }
}

const abs = (n: number | undefined) => (n === undefined ? undefined : Math.abs(n))

function defined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
}

