/** Reads the real GM tab export, if present in fixtures/private (git-ignored). */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importGmCsv } from '../../src/content/gm-import.ts'

const file = join(import.meta.dirname, '../../fixtures/private/gm-tab.csv')

describe.skipIf(!existsSync(file))('GM tab quick references', () => {
  it('finds the reference boxes', async () => {
    const pack = await importGmCsv(readFileSync(file, 'utf8'))
    expect(pack).toBeDefined()
    expect(pack!.quickRules.length).toBeGreaterThan(8)
  })
})
