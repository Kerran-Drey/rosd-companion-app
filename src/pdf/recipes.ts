import type { ItemKind, TableName } from '../content/schema.ts'

/**
 * Where to find things in each supported book.
 *
 * A recipe holds no book text: headings are recognised by the hash of their
 * letters (see headingKey in flow.ts), so a printing with shifted pages still
 * works. To add a book, hash its headings and list what sits below them.
 */

export interface ListSection {
  /** Hash of the section heading. */
  heading: string
  as:
    | { table: 'items'; kind: ItemKind }
    | { table: 'abilities'; isSpell: boolean }
    /** Kinds and uses come from the roll table with this title. */
    | { table: 'items'; rollTable: string; kinds: { from: number; kind: ItemKind }[]; maxUses?: number }
    /** The roll table lists "<item>, <property>"; the section explains the properties. */
    | { table: 'items'; propertyTable: string; kind: ItemKind }
    /** Only the entries that the roll table lists. */
    | { table: 'injuries'; rollTable: string }
  /** Hashes of headings in the section that are not entries. */
  skip?: string[]
}

export interface BookRecipe {
  id: string
  /** Shown to the player. */
  label: string
  packId: string
  /** Headings that identify the book. Most of them must be there. */
  marks: string[]
  lists: ListSection[]
  /** The main rulebook's numeric tables. */
  rules?: {
    xpTable: string
    bonusTable: string
    progressionTable: string
    /** Sections whose text states a number the engine needs. */
    sections: Record<'build' | 'stats' | 'heroic' | 'skills' | 'recruitment' | 'gear' | 'levels' | 'disease' | 'hunger' | 'injury', string>
  }
  /** General traits and limitations, and one chapter per class. */
  options?: { chapter: string; traits: string; limitations: string; major: string; minor: string }
  /** Entries the tested printing gives, to spot a page that was not read. */
  expected: Partial<Record<TableName, number>>
}

export const RECIPES: BookRecipe[] = [
  {
    id: 'core',
    label: 'Rangers of Shadow Deep, Deluxe Edition',
    packId: 'pdf:core',
    marks: ['f045e0533dd8a4f7', '1a32522e120d490e', '27290b291374b2c9', '2eb36f2b0f812cbd', 'fa7bb2397f3dfe76', '7a6cea510934df1f'],
    lists: [
      { heading: 'f045e0533dd8a4f7', as: { table: 'abilities', isSpell: false } },
      { heading: '1a32522e120d490e', as: { table: 'abilities', isSpell: true } },
      { heading: '27290b291374b2c9', as: { table: 'items', kind: 'basic' }, skip: ['520bb9c4820bf916'] },
      { heading: '2eb36f2b0f812cbd', as: { table: 'items', kind: 'magicalEquipment' } },
      {
        heading: '2fe4603556b348c9',
        as: {
          table: 'items',
          rollTable: '06f8c31e0069e274',
          kinds: [
            { from: 1, kind: 'herb' },
            { from: 11, kind: 'potion' },
          ],
          maxUses: 1,
        },
      },
      { heading: '02f0ef50d0b121b0', as: { table: 'items', rollTable: 'c4e0dd208f466e2f', kinds: [{ from: 1, kind: 'magicItem' }] } },
      { heading: '92723687acb60850', as: { table: 'items', propertyTable: '46299cbc1ff70381', kind: 'magicWeapon' } },
      { heading: '6ca40fa5da8bf773', as: { table: 'injuries', rollTable: 'c756e33fa39f02a4' } },
    ],
    rules: {
      xpTable: '5ec1002794f8483d',
      bonusTable: '74b774969344d68e',
      progressionTable: '09649d4bec402758',
      sections: {
        build: 'd986509ac72eb7bc',
        stats: '4b5af442229cf356',
        heroic: '4fed9f499114e572',
        skills: '32c1cf49a2feee26',
        recruitment: 'd70095ca69abd98a',
        gear: '62e968978f2859d0',
        levels: '7a6cea510934df1f',
        disease: 'b8e8c313b6712eb7',
        hunger: 'b454c0e946cbed0a',
        injury: '6ca40fa5da8bf773',
      },
    },
    expected: { items: 77, abilities: 53, injuries: 8, companions: 21, enemies: 30 },
  },
  {
    id: 'heroes',
    label: 'A Gathering of Heroes',
    packId: 'pdf:heroes',
    marks: ['8bdbf2c98cff6b88', '67fce2e4e30779d3', '8c2787c1ebbfc884', '6f1f01beaee50736', '0719df5268843122'],
    lists: [],
    options: {
      chapter: '8bdbf2c98cff6b88',
      traits: '9e27940861d74757',
      limitations: 'd457d71a9f4665d3',
      major: 'f3261d8fe4509762',
      minor: '5fc76ab7ef6c08a6',
    },
    expected: { items: 4, abilities: 13, traits: 51, limitations: 47, classes: 10, companions: 36, enemies: 44 },
  },
]
