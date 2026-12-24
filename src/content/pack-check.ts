import type { ContentPack } from './schema.ts'

/**
 * What a player would expect from a pack but it does not have, in words they
 * can act on. An import that finds nothing should never pass in silence.
 */
export function missingParts(pack: ContentPack): string[] {
  const out: string[] = []
  const book = pack.kind === 'pdf'
  const database = pack.id === DATABASE_PACK_ID
  if ((book || database) && pack.enemies.length === 0) out.push('enemies')
  if (book && pack.quickRules.length === 0) out.push('rules for the Rules tab')
  return out
}

export const DATABASE_PACK_ID = 'personal:database'

/** Plain text about the app and what is stored, for the player to send along with a problem. No entries of any book. */
export function describeSetup(info: { version: string; browser: string; installed: boolean; packs: { id: string; importedAt: string; pack: ContentPack }[]; totals: { enemies: number; rules: number } }): string {
  return [
    `Version: ${info.version}`,
    `Browser: ${info.browser}`,
    `Opened as: ${info.installed ? 'installed app' : 'browser tab'}`,
    ...info.packs.map(
      ({ id, importedAt, pack }) =>
        `${id}: ${pack.enemies.length} enemies, ${pack.companions.length} companions, ${pack.items.length} items, ${pack.quickRules.length} rules sections, rules tables ${pack.rules ? 'yes' : 'no'}, imported ${importedAt}`,
    ),
    ...(info.packs.length ? [] : ['No imported content']),
    `In use: ${info.totals.enemies} enemies, ${info.totals.rules} rules sections`,
  ].join('\n')
}
