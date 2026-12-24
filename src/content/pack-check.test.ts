import { describe, expect, it } from 'vitest'
import { testPack } from '../test/fixtures.ts'
import { describeSetup, missingParts } from './pack-check.ts'
import type { ContentPack } from './schema.ts'

const enemy = { id: 'enemy:1', name: 'Mud Imp', nameHash: '1', hooks: [], source: { pack: 'x' }, stats: { move: 6, fight: 1, shoot: 0, armour: 10, will: 0, health: 4 }, xp: 1 }
const rule = { id: 'r', section: 'Turns', title: 'Order', body: 'Imps first.', source: { pack: 'x' } }
const pack = (more: Partial<ContentPack>): ContentPack => ({ ...testPack({}), enemies: [], quickRules: [], ...more })

describe('missingParts', () => {
  it('names what a book import lacks', () => {
    expect(missingParts(pack({ id: 'pdf:core', kind: 'pdf' }))).toEqual(['enemies', 'rules for the Rules tab'])
    expect(missingParts(pack({ id: 'pdf:core', kind: 'pdf', enemies: [enemy], quickRules: [rule] }))).toEqual([])
  })

  it('expects enemies of the Database tab, and nothing of other packs', () => {
    expect(missingParts(pack({ id: 'personal:database', kind: 'personal' }))).toEqual(['enemies'])
    expect(missingParts(pack({ id: 'personal:rules', kind: 'personal' }))).toEqual([])
  })
})

describe('describeSetup', () => {
  it('gives versions and counts, but no names or text of entries', () => {
    const p = pack({ id: 'pdf:core', kind: 'pdf', enemies: [enemy], quickRules: [rule] })
    const text = describeSetup({
      version: 'v1',
      browser: 'Test',
      installed: true,
      packs: [{ id: p.id, importedAt: '2026-01-01', pack: p }],
      totals: { enemies: 1, rules: 1 },
    })
    expect(text).toContain('Version: v1')
    expect(text).toContain('pdf:core: 1 enemies')
    expect(text).toContain('1 rules sections')
    expect(text).not.toMatch(/Mud Imp|Imps first|Order/)
  })
})
