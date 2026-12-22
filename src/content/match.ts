import { nameKey } from './names.ts'

/**
 * Finds the same entry under a slightly different name. A sheet typed by
 * hand has typos, plurals and notes in brackets that the book does not have.
 */

type Named = { id: string; name: string }

const letters = (s: string) => nameKey(s).replace(/[^a-z0-9]/g, '')
const plain = (s: string) => s.replace(/\([^)]*\)/g, '')

/** Whether two strings differ by at most two single-letter edits. */
function almostEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 2) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length] <= 2
}

/** A class title can be longer in the book: every word of the shorter one must be in it. */
export function findClass<T extends Named>(entry: Named, entries: T[]): T | undefined {
  const words = (s: string) => nameKey(s).split(' ')
  const own = words(entry.name)
  const found = entries.filter((e) => own.every((w) => words(e.name).includes(w)))
  return findSame(entry, entries) ?? (found.length === 1 ? found[0] : undefined)
}

/** The one entry that has the same name, allowing for typos. Undefined when none or several fit. */
export function findSame<T extends Named>(entry: Named, entries: T[]): T | undefined {
  const byId = entries.find((e) => e.id === entry.id)
  if (byId) return byId
  const only = (fits: (e: T) => boolean) => {
    const found = entries.filter(fits)
    return found.length === 1 ? found[0] : undefined
  }
  const key = letters(entry.name)
  const short = letters(plain(entry.name))
  return (
    only((e) => letters(e.name) === key) ??
    only((e) => letters(plain(e.name)) === short) ??
    (short.length >= 8 ? only((e) => almostEqual(letters(plain(e.name)), short)) : undefined)
  )
}
