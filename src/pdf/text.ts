/**
 * Turns the text runs of a PDF page into lines.
 *
 * A PDF only stores pieces of text with a position, so columns and tables
 * have to be rebuilt from the coordinates. Nothing here knows about a book.
 */

/** A piece of text as the PDF stores it. `y` grows upwards, as in the PDF. */
export interface TextRun {
  text: string
  x: number
  y: number
  width: number
  size: number
  font: string
}

export interface PageText {
  /** Page number in the file, from 1. */
  page: number
  width: number
  height: number
  runs: TextRun[]
}

/** Runs on one baseline with no wide gap between them. */
export interface Segment {
  text: string
  x: number
  right: number
  y: number
  size: number
  /** Font of the first run. */
  font: string
}

/** Largest difference in baseline for two runs to count as one line. */
const BASELINE = 3
/** A gap wider than this many font sizes starts a new segment. */
const WIDE_GAP = 1.1

export function cleanText(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    // A change of font can swallow the space before a capital: "oneTwo". Two small letters keep "McName" whole.
    .replace(/([a-z]{2})([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

function joinRuns(runs: TextRun[]): string {
  let out = ''
  let end: number | undefined
  for (const r of runs) {
    // A visible gap is a space even when the PDF does not store one.
    if (end !== undefined && r.x - end > r.size * 0.15 && !/\s$/.test(out) && !/^\s/.test(r.text)) out += ' '
    out += r.text
    end = r.x + r.width
  }
  return cleanText(out)
}

/** Split a page into segments, top to bottom and left to right. */
export function segments(page: PageText): Segment[] {
  const runs = page.runs.filter((r) => r.text.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: TextRun[][] = []
  for (const r of runs) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - r.y) <= BASELINE) row.push(r)
    else rows.push([r])
  }
  const out: Segment[] = []
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x)
    let part: TextRun[] = []
    const flush = () => {
      const last = part.at(-1)
      if (!last) return
      out.push({
        text: joinRuns(part),
        x: part[0].x,
        right: last.x + last.width,
        y: part[0].y,
        size: Math.max(...part.map((p) => p.size)),
        font: part[0].font,
      })
      part = []
    }
    for (const r of row) {
      const last = part.at(-1)
      if (last && r.x - (last.x + last.width) > WIDE_GAP * Math.max(r.size, last.size)) flush()
      part.push(r)
    }
    flush()
  }
  return out
}

/** The value that carries the most weight, such as a page's main font. */
export function mostCommon<T>(values: Iterable<[T, number]>): T | undefined {
  const weight = new Map<T, number>()
  for (const [v, w] of values) weight.set(v, (weight.get(v) ?? 0) + w)
  return [...weight].sort((a, b) => b[1] - a[1])[0]?.[0]
}
