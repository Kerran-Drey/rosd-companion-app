import { hooksFor, type HookTable } from '../content/hooks.ts'
import type { Library } from '../content/library.ts'
import { findSame } from '../content/match.ts'
import { hashName, nameKey, parseName, sha256Hex16 } from '../content/names.ts'
import type {
  Ability,
  ClassFeature,
  Companion,
  ContentPack,
  Enemy,
  Injury,
  Item,
  Limitation,
  RangerClass,
  TableName,
  Trait,
} from '../content/schema.ts'
import { contentPackSchema, TABLES } from '../content/schema.ts'
import type { RulesPatch, RulesTables } from '../engine/rules.ts'
import { SKILL_KEYS, SKILL_LABELS, STAT_LABELS, type StatKey } from '../engine/types.ts'
import type { Block, Book, Entry, FlowItem, Heading, Line } from './flow.ts'
import { headedEntries, headingKey, layoutBook, numberedTable, prose, runInEntries, sectionAfter } from './flow.ts'
import { readListing, type Known } from './listing.ts'
import type { BookRecipe, ListSection } from './recipes.ts'
import { RECIPES } from './recipes.ts'
import { findNumber, readCoreRules, readOptionRules } from './rules-text.ts'
import { readReference } from './reference.ts'
import type { PageText } from './text.ts'

/**
 * Builds a content pack from the text of a player's own rulebook PDF. It runs
 * on the player's device; the PDF is not kept, and nothing is sent anywhere.
 */

export interface BookIssue {
  table: TableName | 'rules'
  message: string
  /** The entry it is about. */
  id?: string
  /** Stats the player can fill in. */
  stats?: StatKey[]
}

export interface BookImport {
  recipe: BookRecipe
  pack: ContentPack
  issues: BookIssue[]
}

export class UnknownBookError extends Error {}

export interface BookOptions {
  /** What the player has already: names to recognise, and values the book leaves out. */
  library?: Library
  now?: Date
  /** The books to look for. */
  recipes?: BookRecipe[]
}

export async function importBook(pages: PageText[], options: BookOptions = {}): Promise<BookImport> {
  if (!pages.some((p) => p.runs.some((r) => r.text.trim()))) {
    throw new UnknownBookError('This PDF has no text in it, only pictures of the pages, so it cannot be read.')
  }
  const book = layoutBook(pages)
  const headings = await indexHeadings(book.flow)
  const recipes = options.recipes ?? RECIPES
  const recipe = recipes.find((r) => r.marks.filter((m) => headings.has(m)).length > r.marks.length / 2)
  if (!recipe) {
    throw new UnknownBookError(`This is not a book the app knows. It can read: ${recipes.map((r) => r.label).join('; ')}.`)
  }
  return new BookReader(book, headings, recipe, options).read()
}

type HeadingIndex = Map<string, number[]>

async function indexHeadings(flow: FlowItem[]): Promise<HeadingIndex> {
  const out: HeadingIndex = new Map()
  for (const [i, f] of flow.entries()) {
    if (f.kind !== 'heading') continue
    const hash = await sha256Hex16(headingKey(f.text))
    out.set(hash, [...(out.get(hash) ?? []), i])
  }
  return out
}

/** Entries by id. An entry read later replaces an earlier one with the same name. */
type Table<T> = Map<string, T>

class BookReader {
  private readonly issues: BookIssue[] = []
  private readonly items: Table<Item> = new Map()
  private readonly abilities: Table<Ability> = new Map()
  private readonly traits: Table<Trait> = new Map()
  private readonly limitations: Table<Limitation> = new Map()
  private readonly classes: Table<RangerClass> = new Map()
  private readonly injuries: Table<Injury> = new Map()
  private readonly companions: Table<Companion> = new Map()
  private readonly enemies: Table<Enemy> = new Map()
  /** Stats a stat block does not print, by entry id. */
  private readonly missing = new Map<string, StatKey[]>()
  private rules: RulesTables | undefined
  private rulesPatch: RulesPatch | undefined

  private readonly book: Book
  private readonly headings: HeadingIndex
  private readonly recipe: BookRecipe
  private readonly options: BookOptions

  constructor(book: Book, headings: HeadingIndex, recipe: BookRecipe, options: BookOptions) {
    this.book = book
    this.headings = headings
    this.recipe = recipe
    this.options = options
  }

  async read(): Promise<BookImport> {
    for (const list of this.recipe.lists) await this.readList(list)
    if (this.recipe.options) await this.readOptions(this.recipe.options)
    await this.readStatBlocks()
    if (this.recipe.rules) await this.readRules(this.recipe.rules)
    this.fillMissingStats()
    const entries = new Set([...this.items.values(), ...this.injuries.values()].map((e) => headingKey(e.name)))
    const reference = await readReference(this.book, this.headings, this.recipe.reference, this.recipe.packId, entries)
    if (reference.missing) {
      this.issues.push({ table: 'rules', message: `${reference.missing} ${reference.missing === 1 ? 'section or table' : 'sections or tables'} for the Rules tab could not be found in this printing.` })
    }

    const pack = contentPackSchema.parse({
      format: 'rosd-companion/content-pack@1',
      id: this.recipe.packId,
      name: this.recipe.label,
      kind: 'pdf',
      createdAt: (this.options.now ?? new Date()).toISOString(),
      ...Object.fromEntries(TABLES.map((t) => [t, [...this[t].values()]])),
      quickRules: reference.rules,
      rules: this.rules,
      rulesPatch: this.rulesPatch,
    })
    for (const [t, n] of Object.entries(this.recipe.expected) as [TableName, number][]) {
      if (pack[t].length !== n) {
        this.issues.push({ table: t, message: `Found ${pack[t].length} ${t}; the printing this was tested with has ${n}.` })
      }
    }
    return { recipe: this.recipe, pack, issues: this.issues }
  }

  // --- Helpers -------------------------------------------------------------

  private section(hash: string, level?: number): FlowItem[] {
    const at = this.headings.get(hash)?.find((i) => level === undefined || (this.book.flow[i] as Heading).level === level)
    return at === undefined ? [] : sectionAfter(this.book.flow, at)
  }

  private table(hash: string) {
    return numberedTable(this.book, async (s) => (await sha256Hex16(headingKey(s))) === hash)
  }

  private async base(table: HookTable | 'companion' | 'enemy', raw: string, e: { bookPage?: number }, description?: string) {
    const { display } = parseName(raw)
    const nameHash = await hashName(display)
    return {
      id: `${table}:${nameHash}`,
      name: display,
      nameHash,
      description: description || undefined,
      hooks: table === 'companion' || table === 'enemy' ? [] : (hooksFor(table, [nameHash]) as string[]),
      source: { pack: this.recipe.packId, page: e.bookPage },
    }
  }

  /** Entries this book and the player's library know, for reading listings. */
  private known(): Known {
    const lib = this.options.library?.tables
    return {
      items: [...this.items.values(), ...(lib?.items.all ?? [])],
      abilities: [...this.abilities.values(), ...(lib?.abilities.all ?? [])],
    }
  }

  // --- Lists ---------------------------------------------------------------

  private async readList(list: ListSection): Promise<void> {
    const section = this.section(list.heading)
    const as = list.as
    if (!section.length) {
      this.issues.push({ table: as.table, message: `A list of ${as.table} was not found in this printing.` })
      return
    }
    const entries: Entry[] = []
    for (const e of headedEntries(section)) {
      if (!list.skip?.includes(await sha256Hex16(headingKey(e.name)))) entries.push(e)
    }
    const byKey = new Map(entries.map((e) => [nameKey(e.name), e]))

    if (as.table === 'abilities') {
      for (const e of entries) await this.addAbility(e, as.isSpell, false)
    } else if (as.table === 'injuries') {
      for (const row of await this.table(as.rollTable)) {
        const e = this.listed('injuries', row, byKey)
        const injury: Injury = await this.base('injury', row.text, e ?? row, e?.text)
        this.injuries.set(injury.id, injury)
      }
    } else if ('propertyTable' in as) {
      for (const row of await this.table(as.propertyTable)) {
        const { name, uses } = splitUses(row.text)
        const [kind, property] = name.split(/, */)
        const e = this.listed('items', { ...row, text: property ?? name }, byKey)
        const plain = this.items.get(`item:${await hashName(kind)}`)
        // A weapon with this property takes no slot at all; others take what the plain weapon takes.
        const free = /does not take up an item slot/i.test(e?.text ?? '')
        const description = [plain?.description, e && `${e.name}: ${e.text}`].filter(Boolean).join('\n')
        await this.addItem(name, e ?? row, description, {
          kind: as.kind,
          maxUses: uses,
          slotModifier: free ? 1 : (plain?.slotModifier ?? 0),
        })
      }
    } else if ('rollTable' in as) {
      const kindOf = (roll: number) => as.kinds.filter((k) => k.from <= roll).at(-1)!.kind
      for (const row of await this.table(as.rollTable)) {
        const { name, uses } = splitUses(row.text)
        const e = this.listed('items', { ...row, text: name }, byKey)
        await this.addItem(name, e ?? row, e?.text, { kind: kindOf(row.from), maxUses: uses ?? as.maxUses })
      }
    } else {
      for (const e of entries) await this.addItem(e.name, e, e.text, { kind: as.kind })
    }
  }

  /** The description of a name in a roll table. */
  private listed(table: TableName, row: { text: string }, byKey: Map<string, Entry>): Entry | undefined {
    const e = byKey.get(nameKey(row.text))
    if (!e) this.issues.push({ table, message: `No description was found for "${row.text}".` })
    return e
  }

  private async addItem(raw: string, at: { bookPage?: number }, description: string | undefined, extra: Partial<Item>) {
    const base = await this.base('item', raw, at, description)
    const baseHash = await hashName(parseName(raw).base)
    const hooks = hooksFor('item', [base.nameHash, baseHash]) as string[]
    const text = description ?? ''
    this.items.set(base.id, {
      ...base,
      hooks,
      baseHash,
      kind: 'basic',
      utility: hooks.includes('herbPouch'),
      ...extra,
      slotModifier: extra.slotModifier ?? slotModifier(text),
      maxUses: extra.maxUses ?? singleUse(text),
    })
  }

  private async addAbility(e: Entry, isSpell: boolean, fromClass: boolean): Promise<Ability> {
    const base = await this.base('ability', e.name, e, e.text)
    const ability: Ability = { ...base, isSpell, classOnly: fromClass, rare: fromClass }
    this.abilities.set(ability.id, ability)
    return ability
  }

  // --- Traits, limitations and classes -------------------------------------

  private async readOptions(o: NonNullable<BookRecipe['options']>): Promise<void> {
    const chapter = this.section(o.chapter)
    const at = async (hash: string) => {
      for (const [i, f] of chapter.entries()) {
        if (f.kind === 'heading' && (await sha256Hex16(headingKey(f.text))) === hash) return sectionAfter(chapter, i)
      }
      return []
    }
    const traitItems = await at(o.traits)
    const entries = runInEntries(traitItems)
    const intro = proseBefore(traitItems)
    const usual = findNumber(intro, 'most traits have a Build Point cost of #') ?? 0.5
    for (const e of entries) {
      const base = await this.base('trait', e.name, e, e.text)
      const trait: Trait = {
        ...base,
        buildPoints: findNumber(e.text, 'costs # (?:full )?Build Point') ?? usual,
        slotModifier: /one extra item slot/i.test(e.text) ? 1 : 0,
      }
      this.traits.set(trait.id, trait)
    }

    const limitationItems = await at(o.limitations)
    const read = readOptionRules(intro, proseBefore(limitationItems), [...this.traits.values()])
    this.rulesPatch = read.patch
    this.reportRules(read.missing)
    for (const severity of ['major', 'minor'] as const) {
      const refund = read.patch.creation?.limitationRefund?.[severity] ?? 0
      for (const e of runInEntries(await at(o[severity]))) {
        const limitation: Limitation = { ...(await this.base('limitation', e.name, e, e.text)), severity, refund }
        this.limitations.set(limitation.id, limitation)
      }
    }
    for (const [i, f] of this.book.flow.entries()) {
      if (f.kind === 'heading' && f.level === 1) await this.readClass(sectionAfter(this.book.flow, i))
    }
  }

  /** A chapter that says how to create a class: a "Creating a …" section, then its parts. */
  private async readClass(chapter: FlowItem[]): Promise<void> {
    const start = chapter.findIndex((f) => f.kind === 'heading' && f.level === 2 && /^Creating an? /i.test(f.text))
    if (start < 0) return
    const title = chapter[start] as Heading
    const name = title.text.replace(/^Creating an? /i, '')

    // Parts are found by the first word of their capital headings.
    const part = (word: RegExp) => {
      const i = chapter.findIndex((f, n) => n > start && f.kind === 'heading' && f.level === 3 && word.test(f.text))
      return i < 0 ? [] : sectionAfter(chapter, i)
    }
    const text = (items: FlowItem[]) => prose(items.filter((f): f is Line => f.kind === 'line'))
    const base = await this.base('class', name, title)
    const problem = (message: string) => this.issues.push({ table: 'classes', id: base.id, message: `${name}: ${message}` })

    const own = async (word: RegExp, table: 'trait' | 'limitation'): Promise<ClassFeature[]> => {
      const entries = runInEntries(part(word))
      if (!entries.length) problem(`no ${table}s were found.`)
      const out: ClassFeature[] = []
      for (const e of entries) {
        const b = await this.base(table, e.name, e, e.text)
        if (table === 'trait' && !this.traits.has(b.id)) {
          this.traits.set(b.id, { ...b, buildPoints: 0, classOnly: true, slotModifier: 0 })
        }
        if (table === 'limitation' && !this.limitations.has(b.id)) {
          this.limitations.set(b.id, { ...b, severity: 'class', refund: 0 })
        }
        out.push({ nameHash: b.nameHash, name: b.name, description: e.text, ref: b.id })
      }
      return out
    }
    const traits = await own(/^TRAITS$/, 'trait')
    const limitations = await own(/^LIMITATIONS$/, 'limitation')

    // New abilities and spells sit in the class's own sections.
    const innate: ClassFeature[] = []
    for (const [i, f] of chapter.entries()) {
      if (f.kind !== 'heading' || f.level !== 2 || !/^(Heroic Abilities|Spells)/.test(f.text)) continue
      const section = sectionAfter(chapter, i)
      const free = /for free/i.test(proseBefore(section))
      for (const e of runInEntries(section)) {
        const a = await this.addAbility(e, /^Spells/.test(f.text), true)
        if (free) innate.push({ nameHash: a.nameHash, name: a.name, ref: a.id })
      }
    }
    // Innate spells and abilities are named in the text of a trait.
    for (const t of traits.filter((x) => /^Innate/.test(x.name))) {
      // Longest names first, so that a short name inside a longer one does not count.
      const names = this.known().abilities.map((a) => a.name).sort((a, b) => b.length - a.length)
      const pattern = new RegExp(`\\b(?:${names.map(escape).join('|')})\\b`, 'g')
      const named = names.length ? (t.description?.match(pattern) ?? []) : []
      for (const name of named) {
        const nameHash = await hashName(name)
        if (!innate.some((x) => x.nameHash === nameHash)) innate.push({ nameHash, name, ref: `ability:${nameHash}` })
      }
      if (!named.length) problem('its innate abilities need the main rulebook, so import that book first and then this one again.')
    }

    const block = chapter.find((f): f is Block => f.kind === 'block' && !f.block.tag)?.block
    const stats = block && Object.values(block.stats).every((v) => v !== null) ? (block.stats as RangerClass['stats']) : undefined
    const skills: RangerClass['skills'] = {}
    let skillCount = 0
    for (const f of chapter) {
      const m = f.kind === 'line' ? /^\u2022 ?([A-Za-z ]+): ([+\-\u2212\u2013]?\d+)$/.exec(f.text) : null
      const key = m && SKILL_KEYS.find((k) => SKILL_LABELS[k].toLowerCase() === m[1].toLowerCase())
      if (!m || !key) continue
      skillCount++
      const v = Number(m[2].replace(/[\u2212\u2013]/, '-'))
      if (v) skills[key] = v
    }
    if (skillCount !== SKILL_KEYS.length) problem(`read ${skillCount} of ${SKILL_KEYS.length} skills.`)
    const buildPoints = findNumber(text(part(/^BUILD POINTS/)), '# Build Points available')
    if (buildPoints === undefined) problem('no build points were found; using 10.')
    const recruitmentPoints = findNumber(text(part(/^RECRUITMENT/)), 'start with # Recruitment Points')
    if (recruitmentPoints === undefined) problem('no recruitment points were found; using the main rulebook\u2019s.')
    if (!stats) {
      problem('its stats could not be read, so it was left out.')
      return
    }
    await this.readClassWeapons(chapter, traits)
    this.classes.set(base.id, {
      ...base,
      abbreviation: name.replace(/[^A-Z]/g, ''),
      buildPoints: buildPoints ?? 10,
      recruitmentPoints,
      stats,
      skills,
      traits,
      limitations,
      innate,
    })
  }

  /** Weapons that only this class can take: in a sidebar named like a trait, or below its equipment. */
  private async readClassWeapons(chapter: FlowItem[], traits: ClassFeature[]): Promise<void> {
    const traitNames = new Set(traits.map((t) => nameKey(t.name)))
    for (const [i, f] of chapter.entries()) {
      if (f.kind !== 'heading' || f.level !== 3) continue
      if (f.boxed && traitNames.has(nameKey(f.text))) {
        const lines = sectionAfter(chapter, i).filter((x): x is Line => x.kind === 'line' && x.boxed)
        await this.addItem(titleCaseName(f.text), f, prose(lines), { kind: 'rare' })
      } else if (/EQUIPMENT$/.test(f.text)) {
        let name: Line | undefined
        let lines: Line[] = []
        const save = async () => {
          if (name) await this.addItem(name.text, name, prose(lines), { kind: 'rare' })
        }
        for (const x of sectionAfter(chapter, i)) {
          if (x.kind !== 'line') continue
          if (x.accent && /^[A-Z][a-z]+( [A-Z][a-z]+)*$/.test(x.text)) {
            await save()
            name = x
            lines = []
          } else if (name) lines.push(x)
        }
        await save()
      }
    }
  }

  // --- Companions and enemies ----------------------------------------------

  private async readStatBlocks(): Promise<void> {
    const flow = this.book.flow
    const known = this.known()
    let className: string | undefined
    for (const [i, f] of flow.entries()) {
      if (f.kind === 'heading' && f.level === 1) className = undefined
      if (f.kind === 'heading' && f.level === 2 && /^Creating an? /i.test(f.text)) className = f.text.replace(/^Creating an? /i, '')
      if (f.kind !== 'block' || !f.block.tag || !f.block.name) continue
      const { block } = f
      const above = lastHeading(flow, i, 2)
      // A class as a companion carries the class's name, whatever its table says.
      const name = className && above && /as a Companion$/i.test(above.text) ? className : block.name!
      const description = this.describe(name, i)
      if (block.tag === 'XP') {
        const base = await this.base('enemy', name, f, description)
        this.enemies.set(base.id, { ...base, stats: block.stats, notes: block.notes || undefined, xp: block.cost })
        this.missing.set(base.id, block.missing)
        // A cost of "NA" is a creature of a spell, not a companion to recruit.
      } else if (block.cost !== null) {
        for (const v of readListing(block.notes, known)) {
          const base = await this.base('companion', name + v.suffix, f, description)
          this.companions.set(base.id, {
            ...base,
            stats: block.stats,
            traitsAndSkills: v.traitsAndSkills.join(', ') || undefined,
            gear: v.gear.join(', ') || undefined,
            spells: v.spells.join(', ') || undefined,
            recruitmentCost: block.cost + v.extraCost,
          })
          this.missing.set(base.id, block.missing)
        }
      }
    }
  }

  /** The text below the nearest heading that names a stat block, or else that has part of its name. */
  private describe(name: string, at: number): string | undefined {
    const flow = this.book.flow
    const key = headingKey(name)
    const page = flow[at].page
    const near = flow
      .map((f, i) => ({ f, i, distance: Math.abs(i - at) + (i > at ? 1000 : 0) }))
      .filter((x) => x.f.kind === 'heading' && x.f.level === 3 && Math.abs(x.f.page - page) <= 1)
      .sort((a, b) => a.distance - b.distance)
      .map((x) => ({ i: x.i, before: x.i < at, key: headingKey((x.f as Heading).text) }))
    const found =
      near.find((h) => h.key === key) ??
      near.find((h) => h.before && h.key.length > 2 && (h.key.includes(key) || key.startsWith(h.key) || key.endsWith(h.key)))
    if (!found) return undefined
    return prose(sectionAfter(flow, found.i).filter((f): f is Line => f.kind === 'line'))
  }

  /** Where the book prints no value, use the player's own, and say so. */
  private fillMissingStats(): void {
    for (const table of ['companions', 'enemies'] as const) {
      for (const e of this[table].values()) {
        const gaps = this.missing.get(e.id) ?? []
        if (!gaps.length) continue
        const before: (Companion | Enemy)[] = this.options.library?.tables[table].all ?? []
        const old = findSame(e, before)
        const stats = { ...e.stats }
        for (const k of gaps) stats[k] = old?.stats[k] ?? null
        e.stats = stats
        const names = gaps.map((k) => STAT_LABELS[k]).join(', ')
        const filled = gaps.every((k) => stats[k] !== null)
        this.issues.push({
          table,
          id: e.id,
          stats: gaps,
          message: `${e.name}: the book\u2019s table has no ${names}.${filled ? ' The value you had before is filled in.' : ''}`,
        })
      }
    }
  }

  // --- Rules tables --------------------------------------------------------

  private async readRules(r: NonNullable<BookRecipe['rules']>): Promise<void> {
    const sections: Record<string, string> = {}
    for (const [k, hash] of Object.entries(r.sections)) {
      sections[k] = prose(this.section(hash, 2).filter((f): f is Line => f.kind === 'line'))
    }
    const baseStats = this.book.flow.find((f): f is Block => f.kind === 'block' && !f.block.tag)?.block.stats
    const bonusRows = await this.titlePage(r.bonusTable)
    const { rules, missing } = readCoreRules(
      {
        book: this.book,
        sections,
        baseStats,
        xpRows: await this.table(r.xpTable),
        bonusPage: bonusRows,
        progressionRows: await this.table(r.progressionTable),
        items: [...this.items.values()],
        injuries: [...this.injuries.values()],
      },
      this.recipe.label,
      this.options.library?.rules,
    )
    this.reportRules(missing)
    if (!missing.length || this.options.library?.rules) this.rules = rules
  }

  private async titlePage(hash: string) {
    for (const page of this.book.pages) {
      for (const s of page.segments) {
        if (/^[A-Z ]{12,}$/.test(s.text) && (await sha256Hex16(headingKey(s.text))) === hash) return page
      }
    }
    return undefined
  }

  private reportRules(missing: string[]): void {
    for (const m of missing) {
      const kept = this.recipe.rules && this.options.library?.rules
      this.issues.push({ table: 'rules', message: `Could not read: ${m}.${kept ? ' The value you had before is kept.' : ''}` })
    }
  }
}

function lastHeading(flow: FlowItem[], before: number, level: number): Heading | undefined {
  for (let i = before - 1; i >= 0; i--) {
    const f = flow[i]
    if (f.kind === 'heading' && f.level <= level) return f
  }
  return undefined
}

/** Lines before the first run-in entry or lower heading. */
function proseBefore(items: FlowItem[]): string {
  const end = items.findIndex((f) => f.kind === 'heading' || (f.kind === 'line' && f.accent && / ?\u2013/.test(f.text)))
  return prose((end < 0 ? items : items.slice(0, end)).filter((f): f is Line => f.kind === 'line' && !f.boxed))
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const titleCaseName = (s: string) => s.toLowerCase().replace(/(^|[ -])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())

/** "Name (5)" is an item with five uses. */
function splitUses(s: string): { name: string; uses: number | undefined } {
  const m = /^(.*?) ?\((\d+)\)$/.exec(s)
  return m ? { name: m[1], uses: Number(m[2]) } : { name: s, uses: undefined }
}

function slotModifier(text: string): number {
  const slots = findNumber(text, 'takes? up # items? slots')
  return slots && slots > 1 ? 1 - slots : 0
}

function singleUse(text: string): number | undefined {
  return /\bper game for each\b|\bonly be used once\b|\bsingle use item\b/i.test(text) ? 1 : undefined
}
