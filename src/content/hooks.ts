/**
 * Rule hooks: entries whose rules need code, such as a trait that cancels a
 * stat penalty.
 *
 * Each hook is identified by the hash of the entry's normalized name (see
 * names.ts), never by the name itself, so the build holds no book names.
 * At import every entry's name is hashed; a match attaches the hook id.
 * Item hooks also match on the base kind before a comma, so a magic
 * "<kind>, <property>" weapon behaves like its kind.
 *
 * Homebrew hooks are named plainly because that content is the author's own.
 */

export type HookTable = 'item' | 'trait' | 'limitation' | 'ability' | 'injury' | 'class'

export const HOOKS = {
  heavyArmourProficient: { table: 'trait', hash: 'c4bb217b4cbb9111' },
  inspirational: { table: 'trait', hash: '8a2edb4736f8dacf' },
  endureHardship: { table: 'trait', hash: 'b9857356ffb46e10' },
  twoWeaponFighter: { table: 'trait', hash: 'cf94bcc893034ff8' },
  throwingKnifeMaster: { table: 'trait', hash: '47f9d1c2cc36d1cf' },
  spellbookCaster: { table: 'trait', hash: '38f0941be1f51161' },
  scrollmaster: { table: 'trait', hash: 'cddde0295c595a2a' },
  favouredWeapon: { table: 'trait', hash: 'b71bd6c207643c67' },
  favouredMagicalEquipment: { table: 'trait', hash: 'aeec759bbee3ead4' },
  innateSpell: { table: 'trait', hash: 'a80519b7ce031949' },
  rareHeroicAbility: { table: 'trait', hash: '5e10e046dbcbbb5d' },
  rareSpell: { table: 'trait', hash: 'ddbc331504c6021d' },
  rareWeapon: { table: 'trait', hash: 'dc59329a013abee7' },
  heavyArmour: { table: 'item', hash: '7bd98263e0225cf5' },
  lightArmour: { table: 'item', hash: '447e254e2aa7f03c' },
  shield: { table: 'item', hash: '072a626ed2d6cc7d' },
  twoHandedWeapon: { table: 'item', hash: '390f9f64d342342f' },
  staff: { table: 'item', hash: '1562206543da7641' },
  crossbow: { table: 'item', hash: '8fd4adeddac337d9' },
  handWeapon: { table: 'item', hash: 'fd161c9e12a40476' },
  dagger: { table: 'item', hash: '6415fae65a2b6778' },
  throwingKnife: { table: 'item', hash: '781dacaf8902ee1e' },
  spellbook: { table: 'item', hash: '32b9ad6bde35dd6a' },
  spellRing: { table: 'item', hash: '4d7b2f2ef692c38f' },
  herbPouch: { table: 'item', hash: '7d525b4dcb64959d' },
  scroll: { table: 'item', hash: 'e16a9d4d1cf9ead8' },
  lostToes: { table: 'injury', hash: '1c5280ea8f4a6380' },
  smashedLeg: { table: 'injury', hash: '8815baabce4d27ef' },
  crushedArm: { table: 'injury', hash: '53e4ea19133a0c25' },
  lostFingers: { table: 'injury', hash: 'cb7e371dd3e69f36' },
  psychologicalScars: { table: 'injury', hash: '739e7f84bf7858f9' },
  neverQuiteAsStrong: { table: 'injury', hash: '7488b8f210d0791f' },
  determineWeakness: { table: 'trait', hash: '72d1f2098ece2aca' },
  holdCreature: { table: 'ability', hash: 'b4627730ec04b855' },
  // Homebrew (ships with the app).
  throwingKnifeBelt: { table: 'item', hash: '269337086e68ac7d' },
  scrollBag: { table: 'item', hash: '10ca077b42c995c0' },
} as const satisfies Record<string, { table: HookTable; hash: string }>

export type HookId = keyof typeof HOOKS

const byTableHash = new Map<string, HookId>()
for (const [id, { table, hash }] of Object.entries(HOOKS)) {
  byTableHash.set(`${table}:${hash}`, id as HookId)
}

/** Hook ids for an entry, from its name hash and (for items) its base-kind hash. */
export function hooksFor(table: HookTable, hashes: string[]): HookId[] {
  const found = new Set<HookId>()
  for (const hash of hashes) {
    const hook = byTableHash.get(`${table}:${hash}`)
    if (hook) found.add(hook)
  }
  return [...found]
}

export function hookHash(id: HookId): string {
  return HOOKS[id].hash
}
