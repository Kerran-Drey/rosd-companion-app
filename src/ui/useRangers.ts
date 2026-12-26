import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteRanger, listRangers, saveRanger } from '../storage/db.ts'
import type { RangerRecord } from '../storage/rangers.ts'

export interface RangersState {
  rangers: RangerRecord[]
  loading: boolean
  error: string | undefined
  /**
   * Update a ranger at once and save it shortly after. `base` is the ranger the
   * change was made to: in a linked party only the fields that differ are written.
   */
  update: (ranger: RangerRecord, base: RangerRecord) => void
  add: (ranger: RangerRecord) => Promise<void>
  remove: (id: string) => Promise<void>
}

const SAVE_DELAY_MS = 300

export function useRangers(): RangersState & { reload: () => Promise<void> } {
  const [rangers, setRangers] = useState<RangerRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const pending = useRef(new Map<string, { record: RangerRecord; timer: ReturnType<typeof setTimeout> }>())

  useEffect(() => {
    listRangers()
      .then(setRangers)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false))
  }, [])

  const flush = useCallback((id: string) => {
    const p = pending.current.get(id)
    if (!p) return
    clearTimeout(p.timer)
    pending.current.delete(id)
    saveRanger(p.record).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  // Save anything pending when the page is hidden or closed.
  useEffect(() => {
    const flushAll = () => [...pending.current.keys()].forEach(flush)
    const onHide = () => document.visibilityState === 'hidden' && flushAll()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushAll)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushAll)
      flushAll()
    }
  }, [flush])

  const update = useCallback(
    (ranger: RangerRecord) => {
      setRangers((rs) => rs.map((r) => (r.id === ranger.id ? ranger : r)))
      const prev = pending.current.get(ranger.id)
      if (prev) clearTimeout(prev.timer)
      pending.current.set(ranger.id, { record: ranger, timer: setTimeout(() => flush(ranger.id), SAVE_DELAY_MS) })
    },
    [flush],
  )

  const add = useCallback(async (ranger: RangerRecord) => {
    const saved = await saveRanger(ranger)
    setRangers((rs) => [saved, ...rs])
  }, [])

  const remove = useCallback(async (id: string) => {
    const p = pending.current.get(id)
    if (p) clearTimeout(p.timer)
    pending.current.delete(id)
    await deleteRanger(id)
    setRangers((rs) => rs.filter((r) => r.id !== id))
  }, [])

  /** Read the rangers again after something else saved them. */
  const reload = useCallback(async () => setRangers(await listRangers()), [])

  return { rangers, loading, error, update, add, remove, reload }
}
