import { hookHash, hooksFor } from './hooks.ts'
import { hashName, parseName } from './names.ts'
import type { ClassFeature, ContentPack } from './schema.ts'
import { contentPackSchema } from './schema.ts'

/**
 * The author's own homebrew, which ships with the app: the Blood Knight
 * class with its traits, limitations, Vampiric Bite and Swarm of Bats, plus
 * the Throwing Knife Belt, the Scroll Bag and a plain Scroll to carry.
 *
 * Where the Blood Knight uses a book entry (one trait and one innate spell),
 * it refers to it by name hash only. Those entries appear once the player
 * imports the book that has them.
 */

export const HOMEBREW_PACK_ID = 'builtin:homebrew'
const source = { pack: HOMEBREW_PACK_ID }

async function entry(raw: string) {
  const parsed = parseName(raw)
  const nameHash = await hashName(raw)
  return { parsed, nameHash }
}

export async function buildHomebrewPack(): Promise<ContentPack> {
  const nightstalker = await entry('Nightstalker')
  const innate = await entry('Innate Abilities and Spells')
  const thirst = await entry('Unquenchable Thirst (CL)')
  const allergy = await entry('Light Allergy (CL)')
  const cursed = await entry('Cursed Blood (CL)')
  const bite = await entry('Vampiric Bite (Class)')
  const bats = await entry('Swarm of Bats (Sp) (Class)')
  const knight = await entry('Blood Knight')
  const belt = await entry('Throwing Knife Belt (Utility)')
  const bag = await entry('Scroll Bag (Utility)')
  const scroll = await entry('Scroll')

  const traits = [
    {
      id: `trait:${nightstalker.nameHash}`,
      name: nightstalker.parsed.display,
      nameHash: nightstalker.nameHash,
      description:
        'In darkness, Blood Knights gain dark vision and a +1 to move and a +1 to fight against living creatures.',
      hooks: [],
      source,
      buildPoints: 0,
      slotModifier: 0,
    },
    {
      id: `trait:${innate.nameHash}`,
      name: innate.parsed.display,
      nameHash: innate.nameHash,
      description:
        'A Blood Knight can turn any of its spells to Swarm of Bats or Hold Creature, and any of his heroic abilities to Vampiric Bite.',
      hooks: [],
      source,
      buildPoints: 0,
      slotModifier: 0,
    },
  ]

  const limitations = [
    {
      e: thirst,
      description:
        'If this figure activates within 4" of an allied figure with 10 or less HP, it must make a Will roll with TN12. If it fails, it must make a Vampiric Bite attack against the ally as an action.',
    },
    {
      e: allergy,
      description:
        'Blood Knights cannot stand bright light: In scenarios that take place in full or partial sunlight, the figure suffers a -1 to all Stats and a -2 to all skills.',
    },
    { e: cursed, description: 'Blood Knights cannot take healing from the "Heal" spell.' },
  ].map(({ e, description }) => ({
    id: `limitation:${e.nameHash}`,
    name: e.parsed.display,
    nameHash: e.nameHash,
    description,
    hooks: [],
    source,
    severity: 'class' as const,
    refund: 0,
  }))

  const abilities = [
    {
      id: `ability:${bite.nameHash}`,
      name: bite.parsed.display,
      nameHash: bite.nameHash,
      description:
        'In combat, make a fight roll. If successful, the caster deals a maximum of 4 damage (excluding damage modifiers) and heals by the same amount. Every three ranger levels, the damage/heal cap increases by 1.',
      hooks: [],
      source,
      isSpell: false,
      classOnly: true,
      rare: true,
    },
    {
      id: `ability:${bats.nameHash}`,
      name: bats.parsed.display,
      nameHash: bats.nameHash,
      description:
        "Casts a 1\" swarm of bats around the caster that negates enemies' supporting figure bonus in combat for one round. Figures activating in the swarm must make a combat roll before taking their normal action. The swarm has 0F and deals a maximum of 2 damage.",
      hooks: [],
      source,
      isSpell: true,
      classOnly: true,
      rare: true,
    },
  ]

  const feature = (e: { parsed: { display: string }; nameHash: string }, table: string, description?: string): ClassFeature => ({
    nameHash: e.nameHash,
    name: e.parsed.display,
    description,
    ref: `${table}:${e.nameHash}`,
  })
  /** A book entry, known to the app only by its hash. */
  const bookRef = (hash: string, table: string): ClassFeature => ({
    nameHash: hash,
    name: 'Book entry (import the book to see it)',
    ref: `${table}:${hash}`,
  })

  const classes = [
    {
      id: `class:${knight.nameHash}`,
      name: knight.parsed.display,
      nameHash: knight.nameHash,
      hooks: [],
      source,
      abbreviation: 'BK',
      buildPoints: 9,
      stats: { move: 6, fight: 2, shoot: 1, armour: 10, will: 4, health: 18 },
      skills: { ancientLore: 3, leadership: -2, pickLock: -1, stealth: 2, survival: -1, swim: -2 },
      traits: [
        feature(nightstalker, 'trait', traits[0].description),
        feature(innate, 'trait', traits[1].description),
        bookRef(hookHash('determineWeakness'), 'trait'),
      ],
      limitations: limitations.map((l) => feature({ parsed: { display: l.name }, nameHash: l.nameHash }, 'limitation', l.description)),
      innate: [
        feature(bite, 'ability'),
        feature(bats, 'ability'),
        bookRef(hookHash('holdCreature'), 'ability'),
      ],
    },
  ]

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
    name: 'Homebrew: Blood Knight, Throwing Knife Belt, Scroll Bag',
    kind: 'builtin',
    createdAt: '2026-12-20T00:00:00.000Z',
    items,
    abilities,
    traits,
    limitations,
    classes,
  })
}
