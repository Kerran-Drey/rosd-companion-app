/**
 * A change to a text, written without the text itself: how many words to keep
 * and to leave out, and the words that are new. Someone who has the same
 * original can apply it; to anyone else it says nothing about the original.
 */
export interface TextPatch {
  /** Fingerprint of the original, to tell whether the patch fits. */
  of: string
  /** Above zero: keep that many words. Below zero: leave them out. A string: new text. */
  ops: (number | string)[]
}

const words = (s: string): string[] => s.match(/\s+|[^\s]+/g) ?? []

/** A 53-bit hash (cyrb53). It only has to tell two editions of a text apart. */
export function fingerprint(s: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export function diffText(from: string, to: string): TextPatch {
  const a = words(from)
  const b = words(to)
  // Longest common subsequence, counted from the end.
  const width = b.length + 1
  const common = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1])
    }
  }
  const ops: TextPatch['ops'] = []
  const add = (op: number | string) => {
    const last = ops.at(-1)
    if (typeof op === 'string' && typeof last === 'string') ops[ops.length - 1] = last + op
    else if (typeof op === 'number' && typeof last === 'number' && op > 0 === last > 0) ops[ops.length - 1] = last + op
    else ops.push(op)
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add(1)
      i++
      j++
    } else if (i < a.length && (j === b.length || common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      add(-1)
      i++
    } else add(b[j++])
  }
  return { of: fingerprint(from), ops }
}

/** Undefined when the patch was made for another text. */
export function patchText(from: string, patch: TextPatch): string | undefined {
  if (fingerprint(from) !== patch.of) return undefined
  const a = words(from)
  let i = 0
  let out = ''
  for (const op of patch.ops) {
    if (typeof op === 'string') out += op
    else {
      if (op > 0) out += a.slice(i, i + op).join('')
      i += Math.abs(op)
    }
  }
  return out
}
