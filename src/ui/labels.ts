import { TABLES, type ContentPack, type TableName } from '../content/schema.ts'

export const TABLE_LABELS: Record<TableName, string> = {
  items: 'Items',
  abilities: 'Heroic abilities and spells',
  traits: 'Traits',
  limitations: 'Limitations',
  classes: 'Classes',
  injuries: 'Injuries',
  companions: 'Companions',
  enemies: 'Enemies',
}

/** What a pack holds, such as "12 items, 3 enemies". */
export function counts(pack: ContentPack): string {
  const parts = TABLES.filter((t) => pack[t].length > 0).map((t) => `${pack[t].length} ${TABLE_LABELS[t].toLowerCase()}`)
  if (pack.quickRules.length) parts.push(`${pack.quickRules.length} rules sections`)
  if (pack.rules) parts.push('rules tables')
  return parts.join(', ') || 'empty'
}
