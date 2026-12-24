import Papa from 'papaparse'
import { SKILL_KEYS } from '../engine/types.ts'
import { hooksFor } from './hooks.ts'
import { hashName, parseName } from './names.ts'
import { DATABASE_PACK_ID } from './pack-check.ts'
import type {
  Ability,
  ClassFeature,
  Companion,
  ContentPack,
  Enemy,
  Injury,
  Item,
  ItemKind,
  Limitation,
  QuickRule,
  RangerClass,
  TableName,
  Trait,
} from './schema.ts'
import { contentPackSchema } from './schema.ts'

/**
 * Import the sheet's Database tab, exported as CSV, into a personal content
 * pack. The pack stays on the player's device; nothing here ships book text.
 *
 * Columns are found by the header names of the sheet, so the tab can gain
 * columns without breaking the import. Derived columns (the FILTER lists
 * that fed dropdowns) are ignored.
 */

export interface ImportIssue {
  table: TableName | 'sheet'
  row?: number
  message: string
}

export interface ImportReport {
  counts: Record<TableName, number>
  issues: ImportIssue[]
}

type Rows = string[][]

/** The sheet's own column headers (written by the sheet's author, not the books). */
export const HEADERS = {
  itemName: 'ITEM LIST',
  itemSlots: 'Item Space Modifier',
  itemUses: 'Max Uses',
  itemDescription: 'Item Description',
  abilityName: 'Heroic Abilities & Spells',
  abilityDescription: 'Description',
  injury: 'Injuries',
  traitName: 'Traits',
  traitDescription: 'Traits Description',
  traitBp: 'Trait BP Cost',
  traitSlots: 'Item Slot Modifier',
  limitationName: 'Limitations',
  limitationDescription: 'Limitations Description',
  limitationRefund: 'Limitations BP Reduction',
  className: 'Classes',
  classAbbreviation: 'Class Abbreviation',
  classBp: 'Class BP',
  classMove: 'ClassMove',
  classInnate: 'Class Innate Spells and Abilities',
  rareSpell: 'Rare Spells',
  rareSpellDescription: 'RS Description',
  rareAbility: 'Rare Heroic Ability',
  rareAbilityDescription: 'RHA Description',
  rareWeapon: 'Rare Weapon',
  rareWeaponDescription: 'RW Description',
  companionName: 'Companion Type',
  companionMove: 'Comp Move',
  companionTraits: 'Comp Traits & Skills',
  companionGear: 'Comp Gear',
  companionSpells: 'Comp Ab&Sp',
  companionRp: 'Comp RP',
  enemyName: 'Enemy Type',
  enemyMove: 'Enemy Move',
  enemyTraits: 'Enemy Traits',
  enemyXp: 'Enemy XP',
  // Optional: rules reminders for the Quick rules tab.
  quickRuleSection: 'Quick Rule Section',
  quickRuleTitle: 'Quick Rule',
  quickRuleText: 'Quick Rule Text',
} as const

export const CLASS_TRAIT_HEADERS = ['Class Trait 1', 'Class Trait 2', 'Class Trait 3', 'Class Trait 4', 'Class Trait 5', 'Class Trait 6']
export const CLASS_LIMITATION_HEADERS = ['Class Lim 1', 'Class Lim 2', 'Class Lim 3']
export const SKILL_HEADERS = [
  'ClassAcrobatics',
  'ClassAncientLore',
  'ClassArmoury',
  'ClassClimb',
  'ClassLeadership',
  'ClassNavigation',
  'ClassPerception',
  'ClassPickLock',
  'ClassReadRunes',
  'ClassStealth',
  'ClassStrength',
  'ClassSurvival',
  'ClassSwim',
  'ClassTrack',
  'ClassTraps',
]

export function parseCsv(text: string): Rows {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: false })
  return result.data.map((r) => r.map((c) => (c ?? '').toString()))
}

/** Numbers as exported by Sheets in any locale: "0.5", "0,5", "-1", "". */
export function parseNumber(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined
  const s = raw.trim().replace(/\u2212/g, '-')
  if (s === '' || s === '-' || s === '–') return undefined
  const normalized = /^-?\d+,\d+$/.test(s) ? s.replace(',', '.') : s
  const n = Number(normalized)
  return Number.isFinite(n) ? n : undefined
}

function text(raw: string | undefined): string | undefined {
  const s = raw?.replace(/\r/g, '').trim()
  return s ? s : undefined
}

class Sheet {
  private readonly header: string[]
  private readonly rows: Rows
  constructor(rows: Rows) {
    this.rows = rows
    this.header = (rows[0] ?? []).map((h) => h.trim())
  }
  col(name: string): number {
    return this.header.indexOf(name)
  }
  cell(row: number, col: number): string | undefined {
    if (col < 0) return undefined
    return this.rows[row]?.[col]
  }
  get length(): number {
    return this.rows.length
  }
}

function itemKind(tags: string[]): ItemKind {
  if (tags.includes('magicWeapon')) return 'magicWeapon'
  if (tags.includes('rare')) return 'rare'
  if (tags.includes('potion')) return 'potion'
  if (tags.includes('herb')) return 'herb'
  if (tags.includes('magicalEquipment')) return 'magicalEquipment'
  if (tags.includes('magicItem')) return 'magicItem'
  return 'basic'
}

export interface ImportOptions {
  packId?: string
  packName?: string
  now?: Date
}

export async function importDatabaseCsv(csv: string, options: ImportOptions = {}) {
  return importDatabaseRows(parseCsv(csv), options)
}

export async function importDatabaseRows(
  rows: Rows,
  options: ImportOptions = {},
): Promise<{ pack: ContentPack; report: ImportReport }> {
  const packId = options.packId ?? DATABASE_PACK_ID
  const source = { pack: packId }
  const sheet = new Sheet(rows)
  const issues: ImportIssue[] = []

  const required = [HEADERS.itemName, HEADERS.abilityName, HEADERS.traitName, HEADERS.className]
  const missing = required.filter((h) => sheet.col(h) < 0)
  if (missing.length) {
    issues.push({
      table: 'sheet',
      message: `This does not look like the Database tab: missing columns ${missing.map((m) => `"${m}"`).join(', ')}.`,
    })
  }

  const items = new Map<string, Item>()
  const abilities = new Map<string, Ability>()
  const traits = new Map<string, Trait>()
  const limitations = new Map<string, Limitation>()
  const classes = new Map<string, RangerClass>()
  const injuries = new Map<string, Injury>()
  const companions = new Map<string, Companion>()
  const enemies = new Map<string, Enemy>()

  const each = async (nameCol: number, fn: (row: number, raw: string) => Promise<void>) => {
    if (nameCol < 0) return
    for (let r = 1; r < sheet.length; r++) {
      const raw = text(sheet.cell(r, nameCol))
      if (raw) await fn(r, raw)
    }
  }
  const num = (r: number, c: number) => parseNumber(sheet.cell(r, c))

  // Items
  const cItem = sheet.col(HEADERS.itemName)
  const cSlots = sheet.col(HEADERS.itemSlots)
  const cUses = sheet.col(HEADERS.itemUses)
  const cItemDesc = sheet.col(HEADERS.itemDescription)
  const addItem = async (raw: string, description: string | undefined, extra: Partial<Item> = {}) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const baseHash = await hashName(parsed.base)
    const id = `item:${nameHash}`
    const existing = items.get(id)
    if (existing) {
      if (!existing.description && description) existing.description = description
      return
    }
    items.set(id, {
      id,
      name: parsed.display,
      nameHash,
      baseHash,
      description,
      hooks: hooksFor('item', [nameHash, baseHash]),
      source,
      kind: itemKind(parsed.tags),
      utility: parsed.tags.includes('utility'),
      slotModifier: 0,
      ...extra,
    })
  }
  await each(cItem, async (r, raw) => {
    const uses = num(r, cUses)
    await addItem(raw, text(sheet.cell(r, cItemDesc)), {
      slotModifier: num(r, cSlots) ?? 0,
      maxUses: uses && uses > 0 ? Math.round(uses) : undefined,
    })
  })
  const cRareWeapon = sheet.col(HEADERS.rareWeapon)
  const cRareWeaponDesc = sheet.col(HEADERS.rareWeaponDescription)
  await each(cRareWeapon, async (r, raw) => {
    await addItem(`${raw} (Rare)`, text(sheet.cell(r, cRareWeaponDesc)))
  })

  // Heroic abilities and spells
  const addAbility = async (raw: string, description: string | undefined, rare: boolean) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const id = `ability:${nameHash}`
    const existing = abilities.get(id)
    if (existing) {
      if (!existing.description && description) existing.description = description
      existing.rare ||= rare
      existing.classOnly ||= parsed.tags.includes('classOnly')
      return
    }
    abilities.set(id, {
      id,
      name: parsed.display,
      nameHash,
      description,
      hooks: hooksFor('ability', [nameHash]),
      source,
      isSpell: parsed.tags.includes('spell'),
      classOnly: parsed.tags.includes('classOnly'),
      rare,
    })
  }
  const cAbility = sheet.col(HEADERS.abilityName)
  const cAbilityDesc = sheet.col(HEADERS.abilityDescription)
  await each(cAbility, async (r, raw) => addAbility(raw, text(sheet.cell(r, cAbilityDesc)), false))
  const cRareSpell = sheet.col(HEADERS.rareSpell)
  const cRareSpellDesc = sheet.col(HEADERS.rareSpellDescription)
  await each(cRareSpell, async (r, raw) => {
    const name = /\(\s*sp\s*\)/i.test(raw) ? raw : `${raw} (Sp)`
    await addAbility(name, text(sheet.cell(r, cRareSpellDesc)), true)
  })
  const cRareAbility = sheet.col(HEADERS.rareAbility)
  const cRareAbilityDesc = sheet.col(HEADERS.rareAbilityDescription)
  await each(cRareAbility, async (r, raw) => addAbility(raw, text(sheet.cell(r, cRareAbilityDesc)), true))

  // Injuries
  await each(sheet.col(HEADERS.injury), async (_r, raw) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const id = `injury:${nameHash}`
    if (!injuries.has(id)) {
      injuries.set(id, { id, name: parsed.display, nameHash, hooks: hooksFor('injury', [nameHash]), source })
    }
  })

  // Traits
  const cTraitDesc = sheet.col(HEADERS.traitDescription)
  const cTraitBp = sheet.col(HEADERS.traitBp)
  const cTraitSlots = sheet.col(HEADERS.traitSlots)
  const addTrait = async (raw: string, description: string | undefined, buildPoints: number, slotModifier: number) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const id = `trait:${nameHash}`
    if (traits.has(id)) return traits.get(id)!
    const trait: Trait = {
      id,
      name: parsed.display,
      nameHash,
      description,
      hooks: hooksFor('trait', [nameHash]),
      source,
      buildPoints,
      slotModifier,
    }
    traits.set(id, trait)
    return trait
  }
  await each(sheet.col(HEADERS.traitName), async (r, raw) => {
    const bp = num(r, cTraitBp)
    if (bp === undefined) issues.push({ table: 'traits', row: r + 1, message: `"${raw.trim()}" has no BP cost; using 0.` })
    await addTrait(raw, text(sheet.cell(r, cTraitDesc)), bp ?? 0, num(r, cTraitSlots) ?? 0)
  })

  // Limitations
  const cLimDesc = sheet.col(HEADERS.limitationDescription)
  const cLimRefund = sheet.col(HEADERS.limitationRefund)
  const addLimitation = async (raw: string, description: string | undefined, refund: number, forceClass = false) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const id = `limitation:${nameHash}`
    if (limitations.has(id)) return limitations.get(id)!
    const severity: Limitation['severity'] =
      forceClass || parsed.tags.includes('classLimitation')
        ? 'class'
        : parsed.tags.includes('major')
          ? 'major'
          : 'minor'
    const lim: Limitation = {
      id,
      name: parsed.display,
      nameHash,
      description,
      hooks: hooksFor('limitation', [nameHash]),
      source,
      severity,
      refund: severity === 'class' ? 0 : refund,
    }
    limitations.set(id, lim)
    return lim
  }
  await each(sheet.col(HEADERS.limitationName), async (r, raw) => {
    const parsed = parseName(raw)
    if (!parsed.tags.includes('major') && !parsed.tags.includes('minor')) {
      issues.push({ table: 'limitations', row: r + 1, message: `"${parsed.display}" is not tagged (Mj) or (Mn); treated as minor.` })
    }
    await addLimitation(raw, text(sheet.cell(r, cLimDesc)), num(r, cLimRefund) ?? 0)
  })

  // Classes
  const cClass = sheet.col(HEADERS.className)
  const cAbbr = sheet.col(HEADERS.classAbbreviation)
  const cClassBp = sheet.col(HEADERS.classBp)
  const cMove = sheet.col(HEADERS.classMove)
  const cInnate = sheet.col(HEADERS.classInnate)
  const skillCols = SKILL_HEADERS.map((h) => sheet.col(h))
  await each(cClass, async (r, raw) => {
    const parsed = parseName(raw)
    const nameHash = await hashName(raw)
    const id = `class:${nameHash}`
    const stat = (i: number) => num(r, cMove + i)
    const statValues = [0, 1, 2, 3, 4, 5].map(stat)
    if (cMove < 0 || statValues.some((v) => v === undefined)) {
      issues.push({ table: 'classes', row: r + 1, message: `"${parsed.display}" is missing a stat; skipped.` })
      return
    }
    const [move, fight, shoot, armour, will, health] = statValues as number[]
    const skills: RangerClass['skills'] = {}
    SKILL_KEYS.forEach((k, i) => {
      const v = num(r, skillCols[i])
      if (v) skills[k] = v
    })
    const features = async (headers: string[], kind: 'trait' | 'limitation'): Promise<ClassFeature[]> => {
      const out: ClassFeature[] = []
      for (const h of headers) {
        const c = sheet.col(h)
        const name = text(sheet.cell(r, c))
        if (!name) continue
        const description = text(sheet.cell(r, c + 1))
        const entry =
          kind === 'trait'
            ? await addTrait(name, description, 0, 0)
            : await addLimitation(name, description, 0, true)
        if (!entry.description && description) entry.description = description
        out.push({ nameHash: entry.nameHash, name: entry.name, description, ref: entry.id })
      }
      return out
    }
    const innate: ClassFeature[] = []
    for (const part of (text(sheet.cell(r, cInnate)) ?? '').split(',')) {
      const name = part.trim()
      if (!name) continue
      const nameHash = await hashName(name)
      innate.push({ nameHash, name: parseName(name).display, ref: `ability:${nameHash}` })
    }
    const bp = num(r, cClassBp)
    if (bp === undefined) issues.push({ table: 'classes', row: r + 1, message: `"${parsed.display}" has no BP; using 10.` })
    classes.set(id, {
      id,
      name: parsed.display,
      nameHash,
      hooks: hooksFor('class', [nameHash]),
      source,
      abbreviation: text(sheet.cell(r, cAbbr)),
      buildPoints: bp ?? 10,
      stats: { move, fight, shoot, armour, will, health },
      skills,
      traits: await features(CLASS_TRAIT_HEADERS, 'trait'),
      limitations: await features(CLASS_LIMITATION_HEADERS, 'limitation'),
      innate,
    })
  })
  for (const cls of classes.values()) {
    for (const f of cls.innate) {
      if (!abilities.has(f.ref!)) {
        issues.push({ table: 'classes', message: `${cls.name}: innate "${f.name}" is not in the abilities list.` })
      }
    }
  }

  // Companions
  const cComp = sheet.col(HEADERS.companionName)
  const cCompMove = sheet.col(HEADERS.companionMove)
  const statLine = (r: number, c0: number) => {
    const v = (i: number) => (c0 < 0 ? null : (num(r, c0 + i) ?? null))
    return { move: v(0), fight: v(1), shoot: v(2), armour: v(3), will: v(4), health: v(5) }
  }
  await each(cComp, async (r, raw) => {
    const nameHash = await hashName(raw)
    const id = `companion:${nameHash}`
    companions.set(id, {
      id,
      name: parseName(raw).display,
      nameHash,
      hooks: [],
      source,
      stats: statLine(r, cCompMove),
      traitsAndSkills: text(sheet.cell(r, sheet.col(HEADERS.companionTraits))),
      gear: text(sheet.cell(r, sheet.col(HEADERS.companionGear))),
      spells: text(sheet.cell(r, sheet.col(HEADERS.companionSpells))),
      recruitmentCost: num(r, sheet.col(HEADERS.companionRp)) ?? null,
    })
  })

  // Enemies
  const cEnemyMove = sheet.col(HEADERS.enemyMove)
  await each(sheet.col(HEADERS.enemyName), async (r, raw) => {
    const nameHash = await hashName(raw)
    const id = `enemy:${nameHash}`
    enemies.set(id, {
      id,
      name: parseName(raw).display,
      nameHash,
      hooks: [],
      source,
      stats: statLine(r, cEnemyMove),
      notes: text(sheet.cell(r, sheet.col(HEADERS.enemyTraits))),
      xp: num(r, sheet.col(HEADERS.enemyXp)) ?? null,
    })
  })

  // Quick rules (optional columns)
  const quickRules = new Map<string, QuickRule>()
  let lastSection = ''
  await each(sheet.col(HEADERS.quickRuleTitle), async (r, raw) => {
    const section = text(sheet.cell(r, sheet.col(HEADERS.quickRuleSection))) ?? lastSection
    lastSection = section
    const id = `rule:${await hashName(`${section}/${raw}`)}`
    quickRules.set(id, { id, section, title: raw, body: text(sheet.cell(r, sheet.col(HEADERS.quickRuleText))) ?? '', source })
  })

  const pack = contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: packId,
    name: options.packName ?? 'My Database tab',
    kind: 'personal',
    createdAt: (options.now ?? new Date()).toISOString(),
    items: [...items.values()],
    abilities: [...abilities.values()],
    traits: [...traits.values()],
    limitations: [...limitations.values()],
    classes: [...classes.values()],
    injuries: [...injuries.values()],
    companions: [...companions.values()],
    enemies: [...enemies.values()],
    quickRules: [...quickRules.values()],
  })
  const counts = {
    items: pack.items.length,
    abilities: pack.abilities.length,
    traits: pack.traits.length,
    limitations: pack.limitations.length,
    classes: pack.classes.length,
    injuries: pack.injuries.length,
    companions: pack.companions.length,
    enemies: pack.enemies.length,
  }
  return { pack, report: { counts, issues } }
}
