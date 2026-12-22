import type { StatKey } from '../engine/types.ts'
import { STAT_KEYS, STAT_LABELS } from '../engine/types.ts'
import type { Segment } from './text.ts'

export type StatLine = Record<StatKey, number | null>

/** A printed stat table: a title row, a row of stat labels, and the values with notes beside them. */
export interface StatBlock {
  /** Missing for a base stat-line, which has no title row of its own. */
  name?: string
  /** RP for a companion, XP for an enemy. */
  tag?: 'RP' | 'XP'
  cost: number | null
  stats: StatLine
  notes: string
  /** Baseline of the block's top row. */
  y: number
  x: number
  /** The block has a notes column, so it runs across the whole page. */
  wide: boolean
  /** Stats with nothing printed for them. */
  missing: StatKey[]
}

const NUMBER = /^[+\-\u2212\u2013]?\d+$/
const NO_VALUE = /^[-\u2212\u2013\u2014*]$/
const ORDINAL = /^(st|nd|rd|th)$/

export const center = (s: Segment) => (s.x + s.right) / 2

/** Horizontal centre of each stat label in a row. */
function labels(row: Segment[]): Map<string, number> {
  const found = new Map<string, number>()
  for (const s of row) {
    if (s.text.length > 45) continue
    for (const word of [...STAT_KEYS.map((k) => STAT_LABELS[k]), 'Notes']) {
      // Labels can share a segment, so place each by its share of the characters.
      const at = new RegExp(`\\b${word}\\b`).exec(s.text)?.index
      if (at === undefined || found.has(word)) continue
      found.set(word, s.x + ((at + word.length / 2) / s.text.length) * (s.right - s.x))
    }
  }
  return found
}

/** Join lines of a printed paragraph or cell. Printed hyphens are part of the word. */
export function joinLines(lines: string[]): string {
  return lines.reduce((out, l) => (out === '' ? l : /[a-z]-$/.test(out) ? out + l : `${out} ${l}`), '')
}

/** Find the stat blocks on a page, and return the text that is not part of one. */
export function takeStatBlocks(all: Segment[]): { blocks: StatBlock[]; rest: Segment[] } {
  const used = new Set<Segment>()
  const blocks: StatBlock[] = []
  for (const y of new Set(all.map((s) => s.y))) {
    const row = all.filter((s) => Math.abs(s.y - y) <= 3 && !used.has(s))
    const at = labels(row)
    // Some tables leave out Move; every other stat must be there.
    if (!STAT_KEYS.every((k) => k === 'move' || at.has(STAT_LABELS[k]))) continue
    const x = Math.min(...at.values())
    const health = at.get(STAT_LABELS.health)!
    const wide = at.has('Notes')

    // Values: the nearest row below with a number under most labels.
    const below = all.filter((s) => s.y < y - 8 && s.y > y - 70 && (NUMBER.test(s.text) || NO_VALUE.test(s.text)))
    const value = (k: StatKey, vy: number) => {
      const c = at.get(STAT_LABELS[k])
      if (c === undefined) return undefined
      return below
        .filter((s) => Math.abs(s.y - vy) <= 4 && Math.abs(center(s) - c) < 20)
        .sort((a, b) => Math.abs(center(a) - c) - Math.abs(center(b) - c))[0]
    }
    const vy = [...new Set(below.map((s) => s.y))].find((v) => STAT_KEYS.filter((k) => value(k, v)).length >= 4)
    if (vy === undefined) continue
    const stats = {} as StatLine
    const missing: StatKey[] = []
    for (const k of STAT_KEYS) {
      const s = value(k, vy)
      if (s) used.add(s)
      stats[k] = s && NUMBER.test(s.text) ? Number(s.text.replace(/[\u2212\u2013]/, '-')) : null
      if (!s) missing.push(k)
    }
    for (const s of row) if (wide || (s.x > x - 30 && s.x < health + 25)) used.add(s)

    const block: StatBlock = { cost: null, stats, notes: '', y, x, wide, missing }
    blocks.push(block)
    if (!wide) continue

    // Notes are centred on the value row, so they end as far below it as they start above it.
    const beside = all.filter((s) => !used.has(s) && s.x > health + 12 && s.y < y - 8)
    const top = Math.max(vy, ...beside.filter((s) => s.y > vy).map((s) => s.y))
    const bottom = vy - (top - vy) - 8
    const lines = beside.filter((s) => s.y >= bottom)
    for (const s of lines) used.add(s)
    block.notes = joinLines(lines.filter((s) => !ORDINAL.test(s.text)).map((s) => s.text))

    const tag = all
      .filter((s) => /^(RP|XP)$/.test(s.text) && s.y > y + 8 && s.y < y + 55 && !used.has(s))
      .sort((a, b) => a.y - b.y)[0]
    if (!tag) continue
    const title = all.filter((s) => Math.abs(s.y - tag.y) <= 9 && !used.has(s) && s.size < 14.5)
    const cost = title.find((s) => s.x > tag.right && /^(\d+|NA|N\/A|[-\u2013*])$/.test(s.text))
    const name = title.filter((s) => s.right < tag.x)
    block.tag = tag.text as 'RP' | 'XP'
    block.name = name.map((s) => s.text).join(' ')
    block.cost = cost && /^\d+$/.test(cost.text) ? Number(cost.text) : null
    block.y = tag.y
    for (const s of [tag, ...name, ...(cost ? [cost] : [])]) used.add(s)
  }
  return { blocks, rest: all.filter((s) => !used.has(s)) }
}
