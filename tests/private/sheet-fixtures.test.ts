/**
 * Reproduces real ranger sheets against the real rules tables.
 *
 * The fixtures hold book content (names and numbers), so they live in
 * fixtures/private, which git ignores. Build them from your own sheet and
 * rulebook (see README). Without them these tests are skipped.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildHomebrewPack } from '../../src/content/homebrew.ts'
import { buildLibrary } from '../../src/content/library.ts'
import { hashName } from '../../src/content/names.ts'
import { contentPackSchema } from '../../src/content/schema.ts'
import { computeRanger, formatWithDamage, type RangerBuild } from '../../src/engine/ranger.ts'
import { upgradeConditions } from '../../src/storage/rangers.ts'

const dir = join(import.meta.dirname, '../../fixtures/private')
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.ranger.json')) : []

const id = async (table: string, name: string) => `${table}:${await hashName(name)}`

describe.skipIf(files.length === 0)('private sheet fixtures', () => {
  for (const file of files) {
    it(`reproduces ${file}`, async () => {
      const fx = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      const pack = contentPackSchema.parse(JSON.parse(readFileSync(join(dir, fx.pack), 'utf8')))
      const lib = buildLibrary([await buildHomebrewPack(), pack])
      const rules = lib.rules!
      const b = fx.build
      const build: RangerBuild = {
        name: b.name,
        startingLevel: b.startingLevel,
        classId: b.class ? await id('class', b.class) : undefined,
        statBuildPoints: b.statBuildPoints,
        skillPoints: b.skillPoints,
        abilityIds: await Promise.all(b.abilities.map((n: string) => id('ability', n))),
        traitIds: await Promise.all(b.traits.map((n: string) => id('trait', n))),
        limitationIds: await Promise.all(b.limitations.map((n: string) => id('limitation', n))),
        recruitmentBuildPoints: b.recruitmentBuildPoints,
        items: await Promise.all(b.items.map((n: string) => id('item', n))),
        knivesInBelt: 0,
        scrollsInBag: 0,
        injuries: await Promise.all(b.injuries.map((n: string) => id('injury', n))),
        conditions: upgradeConditions(b.conditions) as RangerBuild['conditions'],
        levels: b.levels,
      }
      const sheet = computeRanger(build, fx.context, lib, rules)
      const e = fx.expected
      expect(sheet.warnings.filter((w) => w.code === 'content.missing')).toEqual([])
      expect(sheet.level).toBe(e.level)
      expect(sheet.xp.xp).toBe(e.xp)
      expect(sheet.stats).toEqual(e.stats)
      expect(formatWithDamage(sheet.stats.fight, sheet.damage.fight)).toBe(e.fightDisplay)
      expect(sheet.skills).toEqual(e.skills)
      expect(sheet.buildPoints.remaining).toBe(e.buildPointsRemaining)
      expect(sheet.slots.open).toBe(e.openSlots)
      expect(sheet.slots.used).toBe(e.usedSlots)
      expect(sheet.traits.map((t) => t.nameHash)).toEqual(await Promise.all(e.traits.map((n: string) => hashName(n))))
      expect(sheet.limitations.map((l) => l.nameHash)).toEqual(
        await Promise.all(e.limitations.map((n: string) => hashName(n))),
      )
      expect(sheet.recruitment.totalRecruitmentPoints).toBe(e.recruitment.total)
      expect(sheet.recruitment.maxCompanions).toBe(e.recruitment.maxCompanions)
      if (fx.context.players > rules.recruitment.byPlayers.length) {
        expect(sheet.warnings.map((w) => w.code)).toContain('players.unsupported')
      }
      const solo = computeRanger(build, { ...fx.context, players: 1 }, lib, rules)
      expect(solo.recruitment.totalRecruitmentPoints).toBe(e.recruitment.soloTotal)
    })
  }
})
