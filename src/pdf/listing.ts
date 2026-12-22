import { nameKey } from '../content/names.ts'
import type { Ability, Item } from '../content/schema.ts'
import { SKILL_KEYS, SKILL_LABELS } from '../engine/types.ts'

/**
 * Sorts the notes of a companion's stat block into gear, spells and
 * abilities, and traits and skills. A listing with a choice ("A or B") or a
 * paid extra spell becomes one companion per choice, so each has fixed gear
 * and a fixed cost.
 */

export interface Known {
  items: Pick<Item, 'name'>[]
  abilities: Pick<Ability, 'name' | 'isSpell'>[]
}

export interface Listing {
  /** Added to the companion's name to tell choices apart. */
  suffix: string
  extraCost: number
  gear: string[]
  spells: string[]
  traitsAndSkills: string[]
}

const LABEL = /^(?:Spells?|Heroic (?:Actions?|Abilit(?:y|ies))): */i

/** Split on commas and full stops that are not inside brackets. A label counts up to the next full stop. */
function parts(notes: string): { text: string; labelled: boolean }[] {
  return notes.split(/\.(?=\s|$)(?![^(]*\))/).flatMap((sentence) => {
    let labelled = false
    return sentence.split(/,(?=\s|$)(?![^(]*\))/).flatMap((s) => {
      const raw = s.trim()
      labelled ||= LABEL.test(raw)
      const text = raw.replace(LABEL, '')
      return text ? [{ text, labelled }] : []
    })
  })
}

/** "Tracking +5" and "Track +5" are the same skill. */
function asSkill(part: string): string | undefined {
  const m = /^([A-Za-z ]+?) ([+\-\u2212\u2013]\d+)$/.exec(part)
  if (!m) return undefined
  const key = nameKey(m[1])
  // Swimming, Tracking: a doubled last letter is dropped with the ending.
  const stem = key.replace(/([a-z])\1ing$/, '$1').replace(/ing$/, '')
  const skill = SKILL_KEYS.find((k) => [key, stem].includes(SKILL_LABELS[k].toLowerCase()))
  return skill && `${SKILL_LABELS[skill]} ${m[2].replace(/[\u2212\u2013]/, '-')}`
}

export function readListing(notes: string, known: Known): Listing[] {
  const items = new Map(known.items.map((i) => [nameKey(i.name), i.name]))
  const abilities = new Map(known.abilities.map((a) => [nameKey(a.name), a.name]))
  /** An item by name, with "2 Throwing Knives" as two of the item. */
  const asItems = (part: string): string[] | undefined => {
    const m = /^(\d) (.+)$/.exec(part)
    const key = nameKey(m ? m[2] : part)
    const name = items.get(key) ?? items.get(key.replace(/knives$/, 'knife').replace(/s$/, ''))
    return name ? Array<string>(m ? Number(m[1]) : 1).fill(name) : undefined
  }

  const base: Listing = { suffix: '', extraCost: 0, gear: [], spells: [], traitsAndSkills: [] }
  let choices: string[][] = []
  let upgrade: { total: number; cost: number } | undefined
  for (const { text, labelled } of parts(notes)) {
    const part = text.replace(/\(x(\d)\)/i, 'x$1')
    const extra = /^(\d)(?:st|nd|rd|th)? .*\bSpells? \(([+]\d+) ?RP\)$/i.exec(part)
    if (extra) {
      upgrade = { total: Number(extra[1]), cost: Number(extra[2]) }
      continue
    }
    const skill = asSkill(part)
    const either = /^(.+?) or (.+)$/i.exec(part)
    const options = either && [asItems(either[1]), asItems(either[2])]
    const gear = asItems(part)
    if (labelled || abilities.has(nameKey(part)) || /^\d Spells?$/i.test(part)) base.spells.push(abilities.get(nameKey(part)) ?? part)
    else if (skill) base.traitsAndSkills.push(skill)
    else if (options?.[0] && options[1]) choices = [options[0], options[1]]
    else if (gear) base.gear.push(...gear)
    else base.traitsAndSkills.push(part)
  }

  const variants: Listing[] = choices.length
    ? choices.map((c) => ({ ...base, suffix: ` (${c[0]})`, gear: [...c, ...base.gear] }))
    : [base]
  if (!upgrade) return variants
  const { total, cost } = upgrade
  return variants.flatMap((v) => [
    v,
    {
      ...v,
      suffix: `${v.suffix} ${total} Sp`,
      extraCost: cost,
      spells: v.spells.map((s) => (/^\d Spells?$/i.test(s) ? `${total} Spells` : `${s} x${total}`)),
    },
  ])
}
