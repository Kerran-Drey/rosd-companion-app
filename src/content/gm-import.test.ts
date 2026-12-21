import { describe, expect, it } from 'vitest'
import { importGmCsv, isHeading, quickRulesFromGmRows } from './gm-import.ts'

/** Build sparse rows from "A1"-style cells. The text is invented. */
function sheet(cells: Record<string, string>): string[][] {
  const rows: string[][] = []
  for (const [ref, text] of Object.entries(cells)) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref)!
    const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
    const row = Number(m[2]) - 1
    while (rows.length <= row) rows.push([])
    while (rows[row].length <= col) rows[row].push('')
    rows[row][col] = text
  }
  return rows
}

describe('GM tab quick references', () => {
  it('recognises headings', () => {
    expect(isHeading('NAPPING (p. 12)')).toBe(true)
    expect(isHeading('Snack Table')).toBe(true)
    expect(isHeading('1–5')).toBe(false)
    expect(isHeading('Nap length')).toBe(false)
  })

  it('splits the area into boxes, keeping tables and attaching headless blocks', async () => {
    const rows = sheet({
      A1: 'Campaign stuff',
      B3: 'Quick References',
      B5: 'NAPPING (p. 12)', E5: 'SNACKS',
      B6: 'Length', C6: 'Effect', E6: 'Biscuit',
      B7: 'Short', C7: '=+1', E7: 'Cake',
      B8: 'Long', C8: 'Sleepy',
      // A block with no heading of its own, far below: joins the box above-left.
      B14: 'Pillows help.',
      G5: 'Tea Table', G6: '1–3', H6: 'Green', G7: '4–6', H7: 'Black',
    })
    const rules = await quickRulesFromGmRows(rows)
    expect(rules.map((r) => [r.title, r.rows, r.source.page])).toEqual([
      ['Napping', [['Length', 'Effect'], ['Short', '+1'], ['Long', 'Sleepy'], ['Pillows help.']], 12],
      ['Snacks', [['Biscuit'], ['Cake']], undefined],
      ['Tea Table', [['1–3', 'Green'], ['4–6', 'Black']], undefined],
    ])
    expect(rules[0].body).toBe('Length · Effect\nShort · +1\nLong · Sleepy\nPillows help.')
  })

  it('returns no pack for a CSV without the Quick References area', async () => {
    expect(await importGmCsv('a,b\nc,d')).toBeUndefined()
    const pack = await importGmCsv(',Quick References\n,ALPHA RULES\n,One')
    expect(pack?.quickRules.map((q) => q.title)).toEqual(['Alpha Rules'])
  })
})
