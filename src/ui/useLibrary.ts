import { useCallback, useEffect, useState } from 'react'
import { buildHomebrewPack } from '../content/homebrew.ts'
import { buildLibrary, emptyLibrary, type Library } from '../content/library.ts'
import type { ContentPack } from '../content/schema.ts'
import { deletePack, listPacks, savePack, type StoredPack } from '../storage/db.ts'

export interface LibraryState {
  library: Library
  stored: StoredPack[]
  builtin: ContentPack[]
  loading: boolean
  /** Whether rules tables were present when the app opened. */
  startedWithRules: boolean
  error: string | undefined
  /** The library of a linked party: homebrew and changes go to every player, imports stay here. */
  linked?: boolean
  /** Save a pack. Returns it as read back from the device; rejects when it could not be saved. */
  save: (pack: ContentPack) => Promise<ContentPack>
  remove: (id: string) => Promise<void>
}

/** Built-in homebrew plus every pack the player imported, merged in order. */
export function useLibrary(): LibraryState {
  const [builtin, setBuiltin] = useState<ContentPack[]>([])
  const [stored, setStored] = useState<StoredPack[]>([])
  const [library, setLibrary] = useState<Library>(emptyLibrary)
  const [loading, setLoading] = useState(true)
  const [startedWithRules, setStartedWithRules] = useState<boolean>()
  const [error, setError] = useState<string>()

  const refresh = useCallback(async () => {
    try {
      const [homebrew, packs] = await Promise.all([buildHomebrewPack(), listPacks()])
      setBuiltin([homebrew])
      setStored(packs)
      const lib = buildLibrary([homebrew, ...packs.map((p) => p.pack)])
      setLibrary(lib)
      setStartedWithRules((prev) => prev ?? !!lib.rules)
      setError(undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const save = useCallback(
    async (pack: ContentPack) => {
      const saved = await savePack(pack)
      await refresh()
      return saved
    },
    [refresh],
  )
  const remove = useCallback(
    async (id: string) => {
      await deletePack(id)
      await refresh()
    },
    [refresh],
  )

  return { library, stored, builtin, loading, startedWithRules: !!startedWithRules, error, save, remove }
}
