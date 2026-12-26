const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, once: 1, twice: 2,
}

/** "3", "+3", "eight", "1⁄2". */
export function readNumber(s: string | undefined): number | undefined {
  if (!s) return undefined
  const t = s.toLowerCase().replace(/[\u2212\u2013]/g, '-').trim()
  if (/^(1[\u2044/]2|\u00bd)$/.test(t)) return 0.5
  if (t in WORDS) return WORDS[t]
  const n = Number(t)
  return t !== '' && Number.isFinite(n) ? n : undefined
}
