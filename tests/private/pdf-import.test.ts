/**
 * Imports the player's own rulebook PDFs. They live in fixtures/private,
 * which git ignores; without them these tests are skipped.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildLibrary } from '../../src/content/library.ts'
import { contentPackSchema, TABLES } from '../../src/content/schema.ts'
import { parseRules } from '../../src/engine/rules.ts'
import { importBook, type BookImport } from '../../src/pdf/import-book.ts'
import { readPages } from '../../src/pdf/read-pdf.ts'

const file = (name: string) => join(import.meta.dirname, '../../fixtures/private', name)
const has = (...names: string[]) => names.every((n) => existsSync(file(n)))

async function read(name: string, library = buildLibrary([])): Promise<BookImport> {
  const task = getDocument({ data: new Uint8Array(readFileSync(file(name))) })
  const book = await importBook(await readPages(await task.promise), { library })
  await task.destroy()
  return book
}

describe.skipIf(!has('core.pdf', 'heroes.pdf'))('private rulebook PDFs', () => {
  let core: BookImport
  let heroes: BookImport
  beforeAll(async () => {
    core = await read('core.pdf')
    heroes = await read('heroes.pdf', buildLibrary([core.pack]))
  }, 60_000)

  it('reads the main rulebook without anything to check', () => {
    expect(core.recipe.id).toBe('core')
    expect(core.issues).toEqual([])
    expect(() => parseRules(core.pack.rules)).not.toThrow()
  })

  it('reads the supplement, and only asks for stats that the book does not print', () => {
    expect(heroes.recipe.id).toBe('heroes')
    expect(heroes.issues.every((i) => i.stats?.length === 1 && i.stats[0] === 'move')).toBe(true)
    expect(heroes.issues).toHaveLength(4)
  })

  it('fills the Rules tab', () => {
    expect(core.pack.quickRules).toHaveLength(60)
    expect(heroes.pack.quickRules).toHaveLength(4)
    for (const q of [...core.pack.quickRules, ...heroes.pack.quickRules]) {
      expect(q.body.length).toBeGreaterThan(50)
      for (const r of q.rows ?? []) expect(r.every((c) => c !== '')).toBe(true)
    }
  })

  it('gives every entry but a class a description', () => {
    for (const { pack } of [core, heroes]) {
      for (const t of TABLES.filter((x) => x !== 'classes')) {
        expect(pack[t].filter((e) => !e.description).map((e) => e.name)).toEqual([])
      }
    }
  })

  it.skipIf(!has('personal.pack.json'))('agrees with the sheet on most numbers, and wins where it does not', () => {
    const sheet = contentPackSchema.parse(JSON.parse(readFileSync(file('personal.pack.json'), 'utf8')))
    const lib = buildLibrary([core.pack, heroes.pack, sheet])
    let same = 0
    let different = 0
    for (const t of ['companions', 'enemies'] as const) {
      for (const e of sheet[t]) {
        const now = lib.tables[t].byId.get(e.id)!
        expect(now.source.pack).toMatch(/^pdf:/)
        if (JSON.stringify(now.stats) === JSON.stringify(e.stats)) same++
        else different++
      }
    }
    expect(same).toBeGreaterThan(different * 8)
    expect(lib.rules?.companionProgression).toEqual(core.pack.rules?.companionProgression)
  })
})
