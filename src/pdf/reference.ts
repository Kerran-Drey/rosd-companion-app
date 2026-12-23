import { sha256Hex16 } from '../content/names.ts'
import type { QuickRule } from '../content/schema.ts'
import type { Book, FlowItem, Heading, Line } from './flow.ts'
import { findTitle, headingKey, titleCase } from './flow.ts'
import type { RulesGroup } from './recipes.ts'
import { center, joinLines } from './stat-blocks.ts'
import type { Segment } from './text.ts'
import { mostCommon } from './text.ts'

/**
 * Reads the rules sections and reference tables that the Rules tab shows,
 * in the book's own words.
 */

export interface ReferenceTable {
  title: string
  bookPage?: number
  rows: string[][]
  /** Everything the table takes up on the page. */
  used: Set<Segment>
}

/** A die roll, a level range, a list of levels or a modifier. */
const KEY = /^(\d[\d, \u2013-]*\+?(?: ?etc\.)?|[+\-\u2212\u2013]\d+)$/
/** A key that shares its segment with the text beside it. */
const KEY_AND_TEXT = /^(\d[\d, \u2013-]*etc\.|[+\-\u2212\u2013]\d+) (?=[A-Z])/

/** A table with one column of numbers and one of text. */
export async function readTable(book: Book, isTitle: (s: string) => Promise<boolean>): Promise<ReferenceTable | undefined> {
  for (const page of book.pages) {
    const title = await findTitle(page.segments, isTitle)
    if (!title) continue
    const used = new Set([title])
    let name = title.text
    if (!(await isTitle(name))) {
      const second = page.segments.find((n) => n.y < title.y - 5 && n.y > title.y - 20 && Math.abs(center(n) - center(title)) < 15)
      if (second) {
        used.add(second)
        name += ` ${second.text}`
      }
    }
    const top = Math.min(...[...used].map((s) => s.y))
    const middle = page.width / 2
    const full = Math.abs(center(title) - middle) < 60
    const inColumn = (s: Segment) => full || center(s) < middle === center(title) < middle
    const below = page.segments.filter((s) => s.y < top - 5 && inColumn(s))
    const end = Math.max(0, ...below.filter((s) => s.size >= 14.5).map((s) => s.y))
    const cells = below.filter((s) => s.y > end)

    // The key column runs down without large gaps.
    const keys: { segment: Segment; text: string; rest: string }[] = []
    for (const segment of cells) {
      const shared = KEY_AND_TEXT.exec(segment.text)
      const text = shared ? shared[1] : segment.text
      const prev = keys.at(-1)?.segment
      const aligned = !prev || Math.abs(prev.x - segment.x) < 15 || Math.abs(center(prev) - center(segment)) < 15
      if (!KEY.test(text) || !aligned || (prev && prev.y - segment.y > (full ? 80 : 45))) continue
      keys.push({ segment, text, rest: shared ? segment.text.slice(shared[0].length) : '' })
    }
    if (!keys.length) return undefined
    const keyX = center(keys[0].segment)
    const reach = full ? 32 : 16
    const texts = keys.map((k) => (k.rest ? [{ y: k.segment.y, text: k.rest }] : []))
    const headers: Segment[] = []
    const beside: Segment[] = []
    for (const k of keys) used.add(k.segment)
    for (const s of cells) {
      if (used.has(s)) continue
      if (!full && s.y > keys[0].segment.y + 5 && s.font !== page.bodyFont) {
        headers.push(s)
        used.add(s)
        continue
      }
      const near = keys
        .map((k, i) => ({ i, d: Math.abs(k.segment.y - s.y) }))
        .filter((k) => k.d <= reach)
        .sort((a, b) => a.d - b.d)[0]
      if (!near) continue
      texts[near.i].push({ y: s.y, text: s.text })
      beside.push(s)
      used.add(s)
    }
    const keyFirst = beside.every((s) => center(s) > keyX)
    const row = (key: string, text: string) => (keyFirst ? [key, text] : [text, key])
    const text = (list: { y: number; text: string }[]) => joinLines(list.sort((a, b) => b.y - a.y).map((l) => l.text))
    const isKeyHeader = (s: Segment) => Math.abs(center(s) - keyX) < 40
    const header = row(text(headers.filter(isKeyHeader)), text(headers.filter((s) => !isKeyHeader(s))))
    return {
      title: titleCase(name),
      bookPage: page.bookPage,
      rows: [...(headers.length ? [header] : []), ...keys.map((k, i) => row(k.text, text(texts[i])))],
      used,
    }
  }
  return undefined
}

/** Labels in a diagram, such as "A1" or "B2 A1", are set as large as a heading. */
const isLabel = (f: FlowItem) => f.kind === 'heading' && /^([A-Z]\d ?)+$/.test(f.text)

/** Decorative capitals are spaced apart from their word: "L ist". */
const tidyTitle = (s: string) => s.replace(/\b([LR]) (?=[a-z])/g, '$1')

/** Paragraphs, with list items on their own line. */
export function paragraphs(lines: Line[], skip: Set<Segment> = new Set(), breaks: Set<Segment> = new Set()): string {
  const edge = mostCommon(lines.filter((l) => l.boxed).map((l) => [Math.round(l.segment.x), 1] as [number, number]))
  const out: string[][] = []
  let inList = false
  let afterTable = false
  let number = 0
  for (const l of lines) {
    if (skip.has(l.segment)) {
      afterTable = true
      continue
    }
    if (/^\*+$/.test(l.text)) {
      afterTable = true
      continue
    }
    // A sentence can end in a number at the start of a line, so numbered items must count up from 1.
    const counts = Number(/^(\d+)\. /.exec(l.text)?.[1]) === number + 1
    if (counts) number++
    const item = counts || /^\u2022 /.test(l.text)
    // Indents in a sidebar are measured from the sidebar's own edge.
    const offset = l.boxed && edge !== undefined ? l.segment.x - edge : undefined
    const indent = offset === undefined ? l.indent : offset > 15 && offset < 45
    const answer = l.accent && /^(Yes|No)$/.test(l.text)
    const named = l.accent && /^[^.]{2,45} \u2013 /.test(l.text)
    // In a list, the lines of an item are indented and the text after the list is not.
    const starts: boolean = !out.length || afterTable || breaks.has(l.segment) || item || answer || named || (inList ? !indent : indent)
    if (starts) out.push([])
    out.at(-1)!.push(answer ? `${l.text}:` : l.text)
    inList = item || (inList && !starts)
    afterTable = false
  }
  return out.map(joinLines).join('\n')
}

export interface Reference {
  rules: QuickRule[]
  /** Parts of the recipe that this printing does not have. */
  missing: number
}

export async function readReference(
  book: Book,
  headings: Map<string, number[]>,
  groups: RulesGroup[],
  packId: string,
  /** Heading keys of entries that the library shows already, such as single injuries. */
  entries: Set<string>,
): Promise<Reference> {
  const isTitle = (hash: string) => async (s: string) => (await sha256Hex16(headingKey(s))) === hash
  const tables = new Map<string, ReferenceTable>()
  for (const r of groups.flatMap((g) => g.rules)) {
    if (!('table' in r)) continue
    const table = await readTable(book, isTitle(r.table))
    if (table?.rows.length) tables.set(r.table, table)
  }
  const used = new Set([...tables.values()].flatMap((t) => [...t.used]))

  const rules: QuickRule[] = []
  let missing = 0
  const add = (hash: string, section: string, title: string, page: number | undefined, more: Pick<QuickRule, 'body' | 'rows'>) =>
    rules.push({ id: `rule:${packId}:${hash}`, section, title, ...more, source: { pack: packId, page } })

  for (const group of groups) {
    for (const r of group.rules) {
      if ('table' in r) {
        const t = tables.get(r.table)
        if (t) add(r.table, group.title, t.title, t.bookPage, { body: t.rows.map((c) => c.join(' ')).join('\n'), rows: t.rows })
        else missing++
        continue
      }
      const level = r.level ?? 2
      const at = headings.get(r.heading)?.find((i) => (book.flow[i] as Heading).level === level)
      const body = at === undefined ? '' : sectionText(book.flow, at, used, entries, r)
      if (at === undefined || !body) {
        missing++
        continue
      }
      const heading = book.flow[at] as Heading
      add(r.heading, group.title, tidyTitle(heading.text), heading.bookPage, { body })
    }
  }
  return { rules, missing }
}

/** The text below a heading, up to the next section. Lower headings stay in as a line of their own. */
function sectionText(flow: FlowItem[], start: number, used: Set<Segment>, entries: Set<string>, options: { boxes?: boolean; introOnly?: boolean }): string {
  type Part = { title?: string; boxed: boolean; lines: Line[] }
  const main: Part = { boxed: false, lines: [] }
  const parts: Part[] = [main]
  let current: Part | undefined = main
  let box: Part | undefined
  // Text goes on below a diagram, but as a new paragraph.
  const breaks = new Set<Segment>()
  let afterLabel = false
  for (const f of flow.slice(start + 1)) {
    if (isLabel(f)) {
      afterLabel = true
      continue
    }
    if (f.kind === 'heading') {
      if (f.level < 3 || options.introOnly) break
      const part: Part = { title: titleCase(f.text), boxed: f.boxed, lines: [] }
      if (f.boxed) {
        box = part
        if (options.boxes) parts.push(part)
      } else {
        current = entries.has(headingKey(f.text)) ? undefined : part
        if (current) parts.push(part)
      }
    } else if (f.kind === 'line') {
      if (afterLabel) breaks.add(f.segment)
      afterLabel = false
      ;(f.boxed ? box : current)?.lines.push(f)
    }
  }
  return parts
    .map((p) => [p.title, paragraphs(p.lines, used, breaks)].filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n')
}
