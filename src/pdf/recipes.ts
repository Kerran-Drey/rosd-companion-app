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

/** Part of the Rules tab: sections of the book, and tables by the hash of their title. */
export interface RulesGroup {
  /** Shown above the group. These are the app's own words. */
  title: string
  /** In the order shown. */
  rules: (
    | { heading: string; level?: 1 | 2; /** Also take the sidebars in it. */ boxes?: boolean; /** Stop at the first heading of any kind. */ introOnly?: boolean }
    | { table: string }
  )[]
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
  /** Rules text for the Rules tab. */
  reference: RulesGroup[]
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
    reference: [
      {
        title: 'Setting up',
        rules: [
          { heading: '601b61a57700d710' },
          { heading: '2b680e4ca4f5047d' },
          { heading: '9bb6dbd1181e236c' },
        ],
      },
      {
        title: 'Turn and actions',
        rules: [
          { heading: '1b7e9bc3be947372' },
          { heading: '865bbcf9cc7c758b' },
          { heading: '7f823cc69d1c2f69' },
          { table: '0ad9992818be6c06' },
          { heading: 'eb67cbcda501d5bc' },
          { heading: 'b9d8ef6b5b6025a6' },
          { heading: 'b1eb073d615523c0' },
          { heading: 'b15526c9c0e75ace' },
          { heading: '3fd87921e19f48fd' },
          { heading: 'c91eb73514e49c1f' },
        ],
      },
      {
        title: 'Movement',
        rules: [
          { heading: 'a637996908ea3334', boxes: true },
          { heading: '9ad72f706fc6650f' },
          { heading: 'b7780707cbe320f3' },
          { heading: '43bd0cdd1af4eca2' },
          { heading: '53232b397eb60b36' },
          { heading: '7a9404e7776874bc' },
          { heading: 'da7efaf6535bfaf6' },
          { heading: '35d19710631a3c40' },
          { heading: '7aab06cd90b6efab' },
          { table: '8be2ea9b72a9b1fd' },
        ],
      },
      {
        title: 'Combat',
        rules: [
          { heading: '9775e3134fff0912' },
          { heading: 'ae139d8dfba6a9c4' },
          { heading: 'be2fd9954dcc6bf4' },
          { heading: 'c41faeb395c1f0ce' },
          { heading: '800233eefd79d113' },
          { table: 'b30ff8000687f72c' },
          { heading: '6f5a5c61ccdbd8ff' },
        ],
      },
      {
        title: 'Conditions',
        rules: [
          { heading: '5743abddddfa08c1' },
          { heading: 'b8e8c313b6712eb7' },
          { heading: 'b454c0e946cbed0a' },
        ],
      },
      {
        title: 'Skills, heroic abilities and spells',
        rules: [
          { heading: '60445172a24f4ec1' },
          { heading: '41bb26daa2244cee' },
          { heading: '896a94ac22a44c39' },
          { heading: 'e74d42d3dc373a9d' },
        ],
      },
      {
        title: 'Creatures and treasure tokens',
        rules: [
          { heading: '2e37850e775012fd', boxes: true },
          { heading: 'f9120984bd24c9c2' },
        ],
      },
      {
        title: 'After a scenario',
        rules: [
          { heading: '4537db5ca19a0dec', level: 1 },
          { heading: '6ca40fa5da8bf773' },
          { table: 'eb868fe183ec0de7' },
          { table: 'c756e33fa39f02a4' },
          { heading: '97ebd2d47de2bc84' },
          { heading: '82b0c9556f67ec29' },
          { heading: '7a6cea510934df1f' },
          { table: '5ec1002794f8483d' },
          { table: '74b774969344d68e' },
          { heading: '563ddebf89ed8a09' },
          { table: '09649d4bec402758' },
          { heading: '0cb7efbda6b5ca82' },
        ],
      },
      {
        title: 'Treasure',
        rules: [
          { heading: '74ae323f9b9abcff' },
          { table: 'ff68cc5ffb8c8d63' },
          { heading: 'f27a5ad1b1f239cd' },
          { heading: '2fe4603556b348c9' },
          { table: '06f8c31e0069e274' },
          { heading: '92723687acb60850' },
          { table: '46299cbc1ff70381' },
          { heading: '02f0ef50d0b121b0' },
          { table: 'c4e0dd208f466e2f' },
        ],
      },
    ],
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
    reference: [
      {
        title: 'Conditions',
        rules: [
          { heading: '51cc1b67ed85b81b', level: 1, introOnly: true },
        ],
      },
      {
        title: 'Animal companions',
        rules: [
          { heading: 'b54e3915949831db' },
          { heading: '227a5c924b6ca7fe' },
          { heading: 'd22768e2041fc550' },
        ],
      },
    ],
    expected: { items: 4, abilities: 13, traits: 51, limitations: 47, classes: 10, companions: 36, enemies: 44 },
  },
]
