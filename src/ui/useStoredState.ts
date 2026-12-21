import { useCallback, useEffect, useRef, useState } from 'react'
import { loadState, saveState } from '../storage/db.ts'
import type { CampaignState, CurrentScenario } from '../storage/table.ts'

type Values = { campaign: CampaignState; currentScenario: CurrentScenario }

const SAVE_DELAY_MS = 300

/** A state record kept on the device, saved shortly after each change. */
export function useStoredState<K extends keyof Values>(key: K, initial: () => Values[K]) {
  const [value, setValue] = useState<Values[K]>(initial)
  const [loading, setLoading] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<Values[K] | undefined>(undefined)

  useEffect(() => {
    let live = true
    loadState(key)
      .then((v) => {
        if (live && v && latest.current === undefined) setValue(v)
      })
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [key])

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    if (latest.current !== undefined) void saveState(key, latest.current)
  }, [key])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  const update = useCallback(
    (f: (v: Values[K]) => Values[K]) => {
      setValue((v) => {
        const next = f(v)
        latest.current = next
        return next
      })
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DELAY_MS)
    },
    [flush],
  )

  return [value, update, loading] as const
}
