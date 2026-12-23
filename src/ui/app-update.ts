import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/**
 * Keeps an open or installed app up to date. The browser only looks for a new
 * version when a page is loaded, but a phone can keep the app open in the
 * background for days, so this also looks when the player comes back to it.
 */

export type UpdateStatus = 'idle' | 'checking' | 'current' | 'ready' | 'failed'

/** A page this young holds no unsaved input yet, so it can reload by itself. */
const FRESH_MS = 10_000
const CHECK_EVERY_MS = 10 * 60_000
/** How long to wait for a new version to download before giving up. */
const INSTALL_MS = 60_000

let status: UpdateStatus = 'idle'
let registration: ServiceWorkerRegistration | undefined
let lastCheck = 0
let holds = 0
const listeners = new Set<() => void>()

function set(next: UpdateStatus) {
  // Once a new version has taken over, only a reload changes that.
  if (status === 'ready') return
  status = next
  for (const l of listeners) l()
}

export function useUpdateStatus(): UpdateStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

/** Keep the page from reloading by itself, such as during an import. Returns the release. */
export function holdReload(): () => void {
  holds++
  return () => {
    holds--
  }
}

/** Whether a new version is downloaded within the time allowed. */
function installed(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), INSTALL_MS)
    const look = () => {
      if (worker.state === 'installing') return
      clearTimeout(timer)
      resolve(worker.state !== 'redundant')
    }
    worker.addEventListener('statechange', look)
    look()
  })
}

export async function checkForUpdate(): Promise<void> {
  if (status === 'ready' || status === 'checking') return
  if (!registration) return set('failed')
  lastCheck = Date.now()
  set('checking')
  try {
    await registration.update()
    const worker = registration.installing ?? registration.waiting
    if (!worker) return set('current')
    set((await installed(worker)) ? 'ready' : 'failed')
  } catch {
    set('failed')
  }
}

export function startUpdates(): void {
  const start = Date.now()
  registerSW({
    immediate: true,
    onNeedReload() {
      if (holds === 0 && Date.now() - start < FRESH_MS) window.location.reload()
      else set('ready')
    },
    onRegisteredSW(_url, r) {
      registration = r
      lastCheck = Date.now()
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && registration && Date.now() - lastCheck > CHECK_EVERY_MS) void checkForUpdate()
  })
}
