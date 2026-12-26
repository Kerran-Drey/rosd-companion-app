import * as Y from 'yjs'

/**
 * Party records in a shared document. The app keeps working with plain
 * records: an edit is written as the difference between the record the player
 * saw and the one they made, so only the fields they changed are touched and
 * everyone else's changes stay.
 */

type Json = Record<string, unknown>

/** Lists whose entries are edited one by one. Any other list is replaced as a whole. */
const ENTRY_LISTS = new Set(['companions', 'scenarios', 'enemies', 'extraXp'])

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))
  if (!isObject(a) || !isObject(b)) return false
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]))
}

const newUid = () => crypto.randomUUID()

function entryToY(entry: Json, taken: Set<unknown>): Y.Map<unknown> {
  const uid = entry.uid && !taken.has(entry.uid) ? entry.uid : newUid()
  taken.add(uid)
  return objectToY({ ...entry, uid })
}

function objectToY(value: Json): Y.Map<unknown> {
  const map = new Y.Map<unknown>()
  for (const [k, v] of Object.entries(value)) if (v !== undefined) map.set(k, toY(k, v))
  return map
}

function toY(key: string, value: unknown): unknown {
  if (Array.isArray(value) && ENTRY_LISTS.has(key)) {
    const taken = new Set<unknown>()
    return Y.Array.from((value as Json[]).map((e) => entryToY(e, taken)))
  }
  return isObject(value) ? objectToY(value) : value
}

/** Fill a map with a whole record. */
export function putRecord(map: Y.Map<unknown>, value: object): void {
  for (const [k, v] of Object.entries(value)) if (v !== undefined) map.set(k, toY(k, v))
}

export function recordToY(value: object): Y.Map<unknown> {
  return objectToY(value as Json)
}

/** Write what changed between `base` and `next`. */
export function applyChanges(map: Y.Map<unknown>, base: object, next: object): void {
  const b = base as Json
  const n = next as Json
  for (const k of new Set([...Object.keys(b), ...Object.keys(n)])) {
    if (k === 'uid' || same(b[k], n[k])) continue
    const current = map.get(k)
    if (n[k] === undefined) map.delete(k)
    else if (Array.isArray(n[k]) && current instanceof Y.Array) applyList(current as Y.Array<Y.Map<unknown>>, (b[k] ?? []) as Json[], n[k] as Json[])
    else if (isObject(n[k]) && current instanceof Y.Map) applyChanges(current, isObject(b[k]) ? b[k] : {}, n[k])
    else map.set(k, toY(k, n[k]))
  }
}

function applyList(list: Y.Array<Y.Map<unknown>>, base: Json[], next: Json[]): void {
  const indexOf = (uid: unknown) => list.toArray().findIndex((e) => e.get('uid') === uid)
  const before = new Map(base.filter((e) => e.uid).map((e) => [e.uid, e]))
  const kept = new Set(next.map((e) => e.uid))
  for (const uid of before.keys()) {
    const i = kept.has(uid) ? -1 : indexOf(uid)
    if (i >= 0) list.delete(i)
  }
  const taken = new Set<unknown>()
  let previous: unknown
  next.forEach((entry, position) => {
    const was = taken.has(entry.uid) ? undefined : before.get(entry.uid)
    if (was) {
      taken.add(entry.uid)
      const i = indexOf(entry.uid)
      // Missing when someone else removed it: it stays removed.
      if (i < 0) return
      applyChanges(list.get(i), was, entry)
      previous = entry.uid
      return
    }
    const y = entryToY(entry, taken)
    const after = previous === undefined ? -1 : indexOf(previous)
    const at = position === 0 ? 0 : after >= 0 ? after + 1 : list.length
    list.insert(at, [y])
    previous = list.get(at).get('uid')
  })
}
