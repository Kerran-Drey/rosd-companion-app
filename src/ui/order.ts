/** Helpers for a list the player puts in order. The order is kept as a list of ids. */

/** The list with one entry moved to another position. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** Sort entries by the player's order. Entries it does not name yet come first, as they were. */
export function inOrder<T extends { id: string }>(list: T[], order: string[]): T[] {
  if (order.length === 0) return list
  const place = new Map(order.map((id, i) => [id, i]))
  return [...list].sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1))
}

/**
 * The order after the player rearranged the entries on screen. Ids that are not
 * on screen, such as the device's own rangers during a linked party, keep their places.
 */
export function mergeOrder(order: string[], shown: string[]): string[] {
  const onScreen = new Set(shown)
  const known = new Set(order)
  const all = [...shown.filter((id) => !known.has(id)), ...order]
  const next = shown.values()
  return all.map((id) => (onScreen.has(id) ? next.next().value! : id))
}

/** Where an item dragged by `dy` lands: past every neighbour whose middle its leading edge crossed. */
export function dropIndex(tops: number[], heights: number[], from: number, dy: number): number {
  const top = tops[from] + dy
  const bottom = top + heights[from]
  const middle = (i: number) => tops[i] + heights[i] / 2
  let to = from
  while (to < tops.length - 1 && bottom > middle(to + 1)) to++
  while (to > 0 && top < middle(to - 1)) to--
  return to
}
