import { hooksFor } from './hooks.ts'
import { hashName, parseName } from './names.ts'
import type { ContentPack } from './schema.ts'
import { contentPackSchema } from './schema.ts'

/**
 * The author's own homebrew, which ships with the app: the Throwing Knife
 * Belt, the Scroll Bag and a plain Scroll to carry.
 */

export const HOMEBREW_PACK_ID = 'builtin:homebrew'
const source = { pack: HOMEBREW_PACK_ID }

async function entry(raw: string) {
  const parsed = parseName(raw)
  const nameHash = await hashName(raw)
  return { parsed, nameHash }
}

export async function buildHomebrewPack(): Promise<ContentPack> {
  const belt = await entry('Throwing Knife Belt (Utility)')
  const bag = await entry('Scroll Bag (Utility)')
  const scroll = await entry('Scroll')

  const items = [
    {
      id: `item:${belt.nameHash}`,
      name: belt.parsed.display,
      nameHash: belt.nameHash,
      baseHash: belt.nameHash,
      description:
        'A trusty belt for your pointy flying objects. Each knife stored is a (4") missile weapon with a -1 damage modifier.',
      hooks: hooksFor('item', [belt.nameHash]),
      source,
      kind: 'basic' as const,
      utility: true,
      slotModifier: 1,
    },
    {
      id: `item:${bag.nameHash}`,
      name: bag.parsed.display,
      nameHash: bag.nameHash,
      baseHash: bag.nameHash,
      description: "A trusty bag for carrying scrolls. Use if you're carrying at least one scroll.",
      hooks: hooksFor('item', [bag.nameHash]),
      source,
      kind: 'basic' as const,
      utility: true,
      slotModifier: 1,
    },
    {
      id: `item:${scroll.nameHash}`,
      name: scroll.parsed.display,
      nameHash: scroll.nameHash,
      baseHash: scroll.nameHash,
      description: 'One spell, written down to be cast once. Note which spell it holds.',
      hooks: hooksFor('item', [scroll.nameHash]),
      source,
      kind: 'scroll' as const,
      utility: false,
      slotModifier: 0,
      maxUses: 1,
    },
  ]

  return contentPackSchema.parse({
    format: 'rosd-companion/content-pack@1',
    id: HOMEBREW_PACK_ID,
    name: 'Homebrew: Throwing Knife Belt, Scroll Bag',
    kind: 'builtin',
    createdAt: '2026-12-20T00:00:00.000Z',
    items,
  })
}
