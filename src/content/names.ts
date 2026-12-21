/**
 * Name handling for content entries.
 *
 * The sheet kept category tags inside names, such as "Name (Sp)" or
 * "Name (ME)", and some names carried stray line breaks. The app splits
 * tags into typed fields and matches entries by a hash of the normalized
 * name, so the code never needs to contain a book's names.
 */

/** Tags the sheet used inside names, mapped to a typed meaning. */
export const NAME_TAGS = {
  sp: 'spell',
  me: 'magicalEquipment',
  mi: 'magicItem',
  utility: 'utility',
  herb: 'herb',
  pt: 'potion',
  mw: 'magicWeapon',
  rare: 'rare',
  class: 'classOnly',
  mj: 'major',
  mn: 'minor',
  cl: 'classLimitation',
} as const
export type NameTag = (typeof NAME_TAGS)[keyof typeof NAME_TAGS]

const TAG_PATTERN = /\(\s*(sp|me|mi|utility|herb|pt|mw|rare|class|mj|mn|cl)\s*\)?|\b(class)\)/gi

export interface ParsedName {
  /** Display name with tags removed and whitespace tidied. */
  display: string
  /** Lowercase matching key. */
  normalized: string
  /** Lowercase key of the part before the first comma, e.g. a weapon's base kind. */
  base: string
  tags: NameTag[]
}

function tidy(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseName(raw: string): ParsedName {
  const tags = new Set<NameTag>()
  const stripped = tidy(raw).replace(TAG_PATTERN, (_m, a: string | undefined, b: string | undefined) => {
    const key = (a ?? b ?? '').toLowerCase() as keyof typeof NAME_TAGS
    const tag = NAME_TAGS[key]
    if (tag) tags.add(tag)
    return ' '
  })
  const display = tidy(stripped).replace(/[\s,]+$/, '')
  const normalized = normalizeKey(display)
  const base = normalizeKey(display.split(',')[0])
  return { display, normalized, base, tags: [...tags] }
}

function normalizeKey(s: string): string {
  return tidy(s).toLowerCase()
}

/** Key used for hashing: tags stripped, lowercased, whitespace collapsed. */
export function nameKey(raw: string): string {
  return parseName(raw).normalized
}

const encoder = new TextEncoder()

/** First 16 hex characters of SHA-256 of the string. */
export async function sha256Hex16(s: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(s))
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Hash of a name's normalized key. */
export async function hashName(raw: string): Promise<string> {
  return sha256Hex16(nameKey(raw))
}
