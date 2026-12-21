import { parseRules, type RulesTables } from '../engine/rules.ts'
import { contentPackSchema, type ContentPack } from './schema.ts'

/**
 * Pack files: a content pack as JSON, which the player can back up or move
 * to another device. A rules-only file (just the numeric tables) is also
 * accepted and becomes a pack with no entries.
 */

export function parsePackJson(text: string): ContentPack {
  const data: unknown = JSON.parse(text)
  if (data && typeof data === 'object' && 'format' in data) {
    const pack = contentPackSchema.parse(data)
    if (pack.rules) parseRules(pack.rules)
    return pack
  }
  const rules: RulesTables = parseRules(data)
  return contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: 'personal:rules',
    name: rules.source ? `Rules tables (${rules.source})` : 'Rules tables',
    kind: 'personal',
    createdAt: new Date().toISOString(),
    rules,
  })
}

export function packToJson(pack: ContentPack): string {
  return JSON.stringify(pack, null, 2)
}
