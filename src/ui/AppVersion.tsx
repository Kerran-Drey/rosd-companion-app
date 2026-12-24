import { checkForUpdate, useUpdateStatus } from './app-update.ts'

/** Which build this is, such as "2026-12-23 5a7b9bf". */
export const APP_VERSION = `${__APP_BUILD_DATE__} ${__APP_COMMIT__}`

const NOTES = {
  idle: '',
  checking: 'Checking…',
  current: 'You have the newest version.',
  ready: 'A new version is ready.',
  failed: 'Could not check. Are you online?',
}

export function AppVersion() {
  const status = useUpdateStatus()
  return (
    <p className="version">
      <span>Version {APP_VERSION}</span>
      <button type="button" disabled={status === 'checking' || status === 'ready'} onClick={() => void checkForUpdate()}>
        Check for updates
      </button>
      <span role="status">{NOTES[status]}</span>
    </p>
  )
}

export function UpdateBanner() {
  if (useUpdateStatus() !== 'ready') return null
  return (
    <div className="card banner" role="status">
      <span>A new version of the app is ready. What you have saved is kept.</span>
      <button type="button" className="primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  )
}
