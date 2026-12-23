import type { StatBlock } from './stat-blocks.ts'
import { center, joinLines, takeStatBlocks } from './stat-blocks.ts'
import type { PageText, Segment } from './text.ts'
import { mostCommon, segments } from './text.ts'

/**
 * A book as one stream of headings, text lines and stat blocks in reading
 * order: down the left column, then the right, starting again below anything
 * that runs across the page.
 */

interface At {
  /** Page in the file. */
  page: number
  /** Printed page number, when the page shows one. */
  bookPage?: number
}

export interface Heading extends At {
  kind: 'heading'
  /** 1 chapter, 2 section, 3 entry. */
  level: 1 | 2 | 3
  text: string
  boxed: boolean
}

export interface Line extends At {
  kind: 'line'
  text: string
  /** Starts a new paragraph. */
  indent: boolean
  /** Inside a sidebar. */
  boxed: boolean
  /** Starts in another font than the page's body text, such as a bold name. */
  accent: boolean
  segment: Segment
}

export interface Block extends At {
  kind: 'block'
  block: StatBlock
}

export type FlowItem = Heading | Line | Block

export interface PageLayout extends At {
  segments: Segment[]
  bodyFont: string | undefined
  width: number
}

export interface Book {
  pages: PageLayout[]
  flow: FlowItem[]
}

/** Decorative fonts are spaced unevenly ("L ist"), so headings are compared by letters only. */
export const headingKey = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const isBody = (s: Segment) => s.size >= 11.5 && s.size < 14.5

function headingLevel(s: Segment): 1 | 2 | 3 | undefined {
  if (s.size >= 20) return 1
  if (s.size >= 17) return 2
  if (s.size >= 14.5) return 3
  return undefined
}

export function layoutBook(input: PageText[]): Book {
  const pages: PageLayout[] = []
  const flow: FlowItem[] = []
  for (const page of input) {
    const all = segments(page)
    const folio = all.find((s) => /^\d+$/.test(s.text) && s.y < 40 && s.size >= 14.5)
    const at: At = { page: page.page, bookPage: folio ? Number(folio.text) : undefined }
    const bodyFont = mostCommon(all.filter(isBody).map((s) => [s.font, s.text.length] as [string, number]))
    const text = all.filter((s) => s !== folio)
    pages.push({ ...at, segments: text, bodyFont, width: page.width })
    flow.push(...pageFlow(text, page.width, at, bodyFont))
  }
  return { pages, flow }
}

type Placed = { y: number; seg?: Segment; block?: StatBlock }

function pageFlow(all: Segment[], width: number, at: At, bodyFont: string | undefined): FlowItem[] {
  const { blocks, rest } = takeStatBlocks(all)
  const middle = width / 2
  const isLeft = (x: number) => x < middle - 15
  const placed: Placed[] = [...rest.map((seg) => ({ y: seg.y, seg })), ...blocks.map((block) => ({ y: block.y, block }))]
  placed.sort((a, b) => b.y - a.y)

  // A sidebar as wide as the page starts at its heading, so what is beside that heading's lines comes first.
  const wide = (p: Placed) => p.seg !== undefined && isLeft(p.seg.x) && p.seg.right > middle + 15
  const boxTop = placed.find((p, i) => {
    if (!p.seg || headingLevel(p.seg) !== 3 || !isLeft(p.seg.x) || wide(p)) return false
    const below = placed.slice(i + 1).filter((o) => !o.seg || isLeft(o.seg.x))
    const text = below.find((o) => !o.seg || o.seg.text.length > 20)
    return text !== undefined && wide(text) && text.seg !== undefined && isBody(text.seg)
  })

  const ordered: Placed[] = []
  let left: Placed[] = []
  let right: Placed[] = []
  const flush = () => {
    ordered.push(...left, ...right)
    left = []
    right = []
  }
  for (const p of placed) {
    const x = p.seg?.x ?? p.block!.x
    const across = p.seg ? isLeft(x) && p.seg.right > middle + 15 : p.block!.wide
    if (across || p === boxTop) {
      flush()
      ordered.push(p)
    } else if (isLeft(x)) left.push(p)
    else right.push(p)
  }
  flush()

  // Where each column's text starts: indents and sidebars are measured from it.
  // A table can have more lines than the text around it, so the leftmost common start counts.
  const edge = (side: boolean) => {
    const counts = new Map<number, number>()
    for (const s of rest) {
      if (isBody(s) && isLeft(s.x) === side) counts.set(Math.round(s.x), (counts.get(Math.round(s.x)) ?? 0) + 1)
    }
    const most = Math.max(0, ...counts.values())
    const common = [...counts].filter(([, n]) => n >= most / 4).map(([x]) => x)
    return common.length ? Math.min(...common) : undefined
  }
  const edges = { left: edge(true), right: edge(false) }

  const out: FlowItem[] = []
  let boxed = false
  let last: Segment | undefined
  for (const { seg, block } of ordered) {
    if (block) {
      out.push({ kind: 'block', ...at, block })
      last = undefined
      continue
    }
    if (!seg) continue
    const offset = seg.x - ((isLeft(seg.x) ? edges.left : edges.right) ?? seg.x)
    const level = headingLevel(seg)
    if (level) {
      const prev = out.at(-1)
      const gap = last ? last.y - seg.y : 0
      // A heading that takes two lines.
      if (prev?.kind === 'heading' && prev.level === level && gap > 0 && gap < 24) prev.text += ` ${seg.text}`
      else {
        boxed = level === 3 && Math.abs(offset) > 5
        out.push({ kind: 'heading', ...at, level, text: seg.text, boxed })
      }
    } else {
      if (Math.abs(offset) <= 3) boxed = false
      out.push({
        kind: 'line',
        ...at,
        text: seg.text,
        indent: offset > 15 && offset < 45,
        boxed,
        accent: bodyFont !== undefined && seg.font !== bodyFont,
        segment: seg,
      })
    }
    last = seg
  }
  return out
}

/** Items below a heading, up to the next one of the same or a higher level. */
export function sectionAfter(flow: FlowItem[], start: number): FlowItem[] {
  const head = flow[start]
  if (head?.kind !== 'heading') return []
  let end = start + 1
  while (end < flow.length) {
    const f = flow[end]
    if (f.kind === 'heading' && f.level <= head.level) break
    end++
  }
  return flow.slice(start + 1, end)
}

/** Text of a run of lines, with a line break between paragraphs. */
export function prose(lines: Line[]): string {
  const paragraphs: string[][] = []
  for (const l of lines) {
    if (paragraphs.length === 0 || l.indent) paragraphs.push([])
    paragraphs.at(-1)!.push(l.text)
  }
  return paragraphs.map(joinLines).join('\n')
}

export interface Entry extends At {
  name: string
  text: string
}

const where = (f: At): At => ({ page: f.page, bookPage: f.bookPage })

type Draft = { head: Entry; lines: Line[] }
const finish = (drafts: Draft[]): Entry[] => drafts.map(({ head, lines }) => ({ ...head, text: prose(lines) }))

/** Entries set as a capital heading followed by text. Sidebars are left out. */
export function headedEntries(items: FlowItem[]): Entry[] {
  const out: Draft[] = []
  items.forEach((f, i) => {
    if (f.kind === 'heading') {
      if (f.level === 3 && !f.boxed) out.push({ head: { ...where(f), name: titleCase(f.text), text: '' }, lines: [] })
      return
    }
    const cur = out.at(-1)
    if (f.kind !== 'line' || f.boxed || !cur) return
    if (isPlainTitle(f, cur.lines.at(-1), items[i + 1])) out.push({ head: { ...where(f), name: f.text, text: '' }, lines: [] })
    else cur.lines.push(f)
  })
  return finish(out)
}

/** A name set as an ordinary line: short, every word capitalised, between two finished sentences. */
function isPlainTitle(line: Line, before: Line | undefined, after: FlowItem | undefined): boolean {
  return (
    !line.indent &&
    /^[A-Z][a-z'\u2019-]+( (of|the|with|to|[A-Z][a-z'\u2019-]+)){1,4}$/.test(line.text) &&
    !!before &&
    /[.)]$/.test(before.text) &&
    after?.kind === 'line' &&
    /^[A-Z]/.test(after.text)
  )
}

/** Entries set as a bold name, a dash and the text on the same line. */
export function runInEntries(items: FlowItem[]): Entry[] {
  const out: Draft[] = []
  let open = false
  for (const f of items) {
    if (f.kind === 'heading') {
      if (!f.boxed) open = false
      continue
    }
    if (f.kind !== 'line' || f.boxed) continue
    const m = f.accent ? /^([A-Z][^\u2013:.]{2,45}?) ?\u2013 ?(.*)$/.exec(f.text) : null
    if (m) {
      out.push({ head: { ...where(f), name: m[1], text: '' }, lines: [{ ...f, indent: false, text: m[2] }] })
      open = true
    } else if (f.accent && (/^[A-Z][\w ]{3,30}:/.test(f.text) || /^[A-Z][\w ]{2,24}$/.test(f.text))) open = false
    else if (open) out.at(-1)!.lines.push(f)
  }
  return finish(out)
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'for', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with'])

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.replace(/(^|[-(])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())))
    .join(' ')
}

export interface TableRow {
  from: number
  text: string
  bookPage?: number
}

/**
 * Rows of a two-column table: a number (or range) and the text beside it.
 * Text on several lines goes with the nearest number.
 */
export async function numberedTable(book: Book, isTitle: (s: string) => Promise<boolean>): Promise<TableRow[]> {
  for (const page of book.pages) {
    const title = await findTitle(page.segments, isTitle)
    if (!title) continue
    const middle = page.width / 2
    const side = center(title) < middle
    const cells = page.segments.filter(
      (s) => s.y < title.y - 5 && s.font === page.bodyFont && s.size < 14.5 && center(s) < middle === side,
    )
    const numbers: { from: number; y: number; right: number; x: number }[] = []
    for (const s of cells) {
      const m = /^(\d+)(?:[\u2013-]\d+)?$/.exec(s.text)
      const prev = numbers.at(-1)
      if (!m || (prev && (prev.y - s.y > 45 || Math.abs(center(s) - prev.x) > 15))) continue
      numbers.push({ from: Number(m[1]), y: s.y, right: s.right, x: center(s) })
    }
    const texts = numbers.map(() => [] as string[])
    for (const s of cells) {
      const near = numbers
        .map((n, i) => ({ i, d: Math.abs(n.y - s.y), beside: s.x > n.right }))
        .filter((n) => n.beside && n.d <= 16)
        .sort((a, b) => a.d - b.d)[0]
      if (near) texts[near.i].push(s.text)
    }
    return numbers.map((n, i) => ({ from: n.from, text: joinLines(texts[i]), bookPage: page.bookPage }))
  }
  return []
}

/** A table title is set in capitals. It can take two lines, so also try a line together with the one below it. */
export async function findTitle(all: Segment[], isTitle: (s: string) => Promise<boolean>): Promise<Segment | undefined> {
  for (const s of all) {
    if (!/^[A-Z][A-Z ,'\u2019-]{8,}$/.test(s.text)) continue
    if (await isTitle(s.text)) return s
    const next = all.find((n) => n.y < s.y - 5 && n.y > s.y - 20 && Math.abs(center(n) - center(s)) < 15)
    if (next && (await isTitle(`${s.text} ${next.text}`))) return s
  }
  return undefined
}
