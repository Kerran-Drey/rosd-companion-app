import { HOOKS, type HookId } from '../content/hooks.ts'
import type { Library } from '../content/library.ts'
import { nameKey } from '../content/names.ts'
import type { RangerClass, Trait } from '../content/schema.ts'
import type { RangerBuild } from './ranger.ts'

/**
 * Rare picks need a trait: a rare heroic ability, a rare spell or a rare
 * weapon that the ranger's class does not give them. This keeps the build in
 * step both ways: picking such an entry adds its trait, dropping the last one
 * drops the trait again, and removing the trait removes the entries that
 * needed it.
 */
type RareKind = 'rareHeroicAbility' | 'rareSpell' | 'rareWeapon'
const KINDS: RareKind[] = ['rareHeroicAbility', 'rareSpell', 'rareWeapon']

/** The library trait for a hook, by its hook or, for packs imported before the hook existed, by its name hash. */
export function traitWithHook(lib: Library, hook: HookId): Trait | undefined {
  return lib.tables.traits.all.find((t) => t.hooks.includes(hook) || t.nameHash === HOOKS[hook].hash)
}

/** Whether a class gives or names this entry: one of its innate abilities, or named in its texts. */
export function classCovers(cls: RangerClass | undefined, entry: { id: string; name: string; nameHash: string }): boolean {
  if (!cls) return false
  if (cls.innate.some((f) => f.ref === entry.id || f.nameHash === entry.nameHash)) return true
  const key = nameKey(entry.name)
  if (!key) return false
  const texts = [cls.description, ...[...cls.traits, ...cls.limitations, ...cls.innate].flatMap((f) => [f.name, f.description])]
  return texts.some((t) => !!t && nameKey(t).includes(key))
}

/** Ids of the build's entries that need each rare trait. */
function needs(build: RangerBuild, lib: Library): Record<RareKind, { abilityIds: Set<string>; itemIds: Set<string> }> {
  const cls = build.classId ? lib.tables.classes.byId.get(build.classId) : undefined
  const out = Object.fromEntries(KINDS.map((k) => [k, { abilityIds: new Set<string>(), itemIds: new Set<string>() }])) as ReturnType<
    typeof needs
  >
  for (const id of build.abilityIds) {
    const a = lib.tables.abilities.byId.get(id)
    if (a?.rare && !classCovers(cls, a)) out[a.isSpell ? 'rareSpell' : 'rareHeroicAbility'].abilityIds.add(id)
  }
  for (const id of build.items) {
    const i = lib.tables.items.byId.get(id)
    if (i?.kind === 'rare' && !classCovers(cls, i)) out.rareWeapon.itemIds.add(id)
  }
  return out
}

export function syncRareTraits(prev: RangerBuild, next: RangerBuild, lib: Library): RangerBuild {
  const before = needs(prev, lib)
  // An entry from a book that is not on this device may still need the trait.
  const here = (e: { source: { pack: string } } | undefined) => !!e && e.source.pack !== 'missing'
  const unknown = !next.abilityIds.every((id) => here(lib.tables.abilities.byId.get(id))) || !next.items.every((id) => !id || here(lib.tables.items.byId.get(id)))
  let build = next
  for (const kind of KINDS) {
    const trait = traitWithHook(lib, kind)
    if (!trait) continue
    const had = prev.traitIds.includes(trait.id)
    const has = build.traitIds.includes(trait.id)
    const need = needs(build, lib)[kind]
    const needed = need.abilityIds.size + need.itemIds.size > 0
    if (had && !has) {
      // The player removed the trait: drop what depended on it.
      build = {
        ...build,
        abilityIds: build.abilityIds.filter((id) => !need.abilityIds.has(id)),
        items: build.items.filter((id) => !need.itemIds.has(id)),
      }
    } else if (needed && !has) {
      build = { ...build, traitIds: [...build.traitIds, trait.id] }
    } else if (!needed && has && !unknown && before[kind].abilityIds.size + before[kind].itemIds.size > 0) {
      build = { ...build, traitIds: build.traitIds.filter((id) => id !== trait.id) }
    }
  }
  return build
}
