import { parseCsv } from './database-import.ts'
import { hashName } from './names.ts'
import { contentPackSchema, type ContentPack, type QuickRule } from './schema.ts'

/**
 * Reads the "Quick References" area of the sheet's GM tab, exported as CSV.
 *
 * The area is laid out by hand as boxes: a heading cell (in capitals, or a
 * title ending in "Table") with its rows below it. Each box becomes one quick
 * rule whose rows keep the box's cells, so tables stay tables.
 *
 * Cells are grouped into blocks of neighbours (allowing one blank column or up
 * to two blank rows between them). Inside a block, each cell belongs to the
 * nearest heading above it at or left of its column. A block with no heading
 * joins the nearest heading above and to its left.
 */

export const QUICK_REFERENCES_ANCHOR = 'Quick References'
export const GM_QUICK_RULES_PACK_ID = 'personal:gm-quick-references'

interface Cell {
  row: number
  col: number
  text: string
}

const PAGE = /\s*\(p(?:g)?\.\s*(\d+)\)\s*$/i

export function isHeading(text: string): boolean {
  const t = text.replace(PAGE, '')
  return (/^[^a-z]*[A-Z]{3}[^a-z]*$/.test(t) && t.length >= 4) || /^[A-Z][\w' -]* Table$/.test(t)
}

/** Spreadsheet formulas exported as text, such as "=+2", show their value. */
const clean = (s: string) => s.replace(/\r/g, '').trim().replace(/^=(?=[+-]?\d)/, '')

export function findQuickReferences(rows: string[][]): { row: number; col: number } | undefined {
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].findIndex((v) => clean(v ?? '') === QUICK_REFERENCES_ANCHOR)
    if (c >= 0) return { row: r, col: c }
  }
  return undefined
}

const near = (a: Cell, b: Cell) => Math.abs(a.row - b.row) <= 3 && Math.abs(a.col - b.col) <= (a.row === b.row ? 2 : 0)
  || (Math.abs(a.row - b.row) === 1 && Math.abs(a.col - b.col) <= 2)

/** Blocks of neighbouring cells. */
function blocks(cells: Cell[]): Cell[][] {
  const seen = new Set<Cell>()
  const out: Cell[][] = []
  for (const start of cells) {
    if (seen.has(start)) continue
    const block: Cell[] = []
    const queue = [start]
    seen.add(start)
    while (queue.length) {
      const c = queue.pop()!
      block.push(c)
      for (const d of cells) {
        if (!seen.has(d) && near(c, d)) {
          seen.add(d)
          queue.push(d)
        }
      }
    }
    out.push(block)
  }
  return out
}

/** The heading a cell falls under: the closest one above it, at or left of its column. */
function ownerOf(cell: { row: number; col: number }, headings: Cell[]): Cell | undefined {
  return headings
    .filter((h) => h.row < cell.row && h.col <= cell.col)
    .sort((a, b) => b.row - a.row || b.col - a.col)[0]
}

export async function quickRulesFromGmRows(rows: string[][], packId = GM_QUICK_RULES_PACK_ID): Promise<QuickRule[]> {
  const anchor = findQuickReferences(rows)
  if (!anchor) return []
  const cells: Cell[] = []
  for (let r = anchor.row + 1; r < rows.length; r++) {
    rows[r].forEach((v, c) => {
      const text = clean(v ?? '')
      if (text && c >= anchor.col) cells.push({ row: r, col: c, text })
    })
  }
  const allHeadings = cells.filter((c) => isHeading(c.text))
  const boxes = new Map<Cell, Cell[]>(allHeadings.map((h) => [h, []]))
  for (const block of blocks(cells)) {
    const headings = block.filter((c) => isHeading(c.text))
    const body = block.filter((c) => !isHeading(c.text))
    if (headings.length === 0) {
      const top = { row: Math.min(...body.map((c) => c.row)), col: Math.min(...body.map((c) => c.col)) }
      const owner = ownerOf(top, allHeadings)
      if (owner) boxes.get(owner)!.push(...body)
      continue
    }
    for (const cell of body) {
      const owner = ownerOf(cell, headings) ?? ownerOf(cell, allHeadings)
      if (owner) boxes.get(owner)!.push(cell)
    }
  }

  const out: QuickRule[] = []
  for (const h of [...allHeadings].sort((a, b) => a.row - b.row || a.col - b.col)) {
    const body = boxes.get(h)!
    if (body.length === 0) continue
    const byRow = new Map<number, Cell[]>()
    for (const c of body) byRow.set(c.row, [...(byRow.get(c.row) ?? []), c])
    const tableRows = [...byRow.keys()]
      .sort((a, b) => a - b)
      .map((r) => byRow.get(r)!.sort((a, b) => a.col - b.col).map((c) => c.text))
    const title = h.text.replace(PAGE, '').trim()
    const page = PAGE.exec(h.text)?.[1]
    out.push({
      id: `rule:${await hashName(`gm/${title}`)}`,
      section: QUICK_REFERENCES_ANCHOR,
      title: titleCase(title),
      body: tableRows.map((r) => r.join(' · ')).join('\n'),
      rows: tableRows,
      source: { pack: packId, ...(page ? { page: Number(page) } : {}) },
    })
  }
  return out
}

function titleCase(s: string): string {
  if (/[a-z]/.test(s)) return s
  return s.toLowerCase().replace(/(^|[\s(/&-])(\p{L})/gu, (_m, p: string, l: string) => p + l.toUpperCase())
}

/** A content pack holding only the GM tab's quick references. */
export async function importGmCsv(csv: string, now = new Date()): Promise<ContentPack | undefined> {
  const rows = parseCsv(csv)
  if (!findQuickReferences(rows)) return undefined
  return contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: GM_QUICK_RULES_PACK_ID,
    name: 'GM tab quick references',
    kind: 'personal',
    createdAt: now.toISOString(),
    quickRules: await quickRulesFromGmRows(rows),
  })
}
