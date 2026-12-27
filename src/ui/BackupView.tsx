import { useState } from 'react'
import { backupToJson, restoreBackup } from '../storage/backup.ts'
import { download } from './util.ts'

/** One file with everything on this device, to move to another device or address. */
export function BackupView() {
  const [message, setMessage] = useState<string>()
  const [restored, setRestored] = useState(false)
  const [busy, setBusy] = useState(false)

  async function run(what: string, f: () => Promise<string>) {
    setBusy(true)
    try {
      setMessage(await f())
    } catch (e) {
      setMessage(`Could not ${what}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const backUp = () =>
    run('make the backup', async () => {
      download(`rosd-companion-${new Date().toISOString().slice(0, 10)}.backup.json`, await backupToJson())
      return 'Backup made. Check that the file is in your downloads.'
    })

  const restore = (file: File) =>
    run(`restore ${file.name}`, async () => {
      const r = await restoreBackup(await file.text())
      setRestored(true)
      const parts = [
        `${r.packs} content import${r.packs === 1 ? '' : 's'}`,
        `${r.rangers} ranger${r.rangers === 1 ? '' : 's'}`,
        ...(r.state.includes('campaign') ? ['the campaign'] : []),
        ...(r.state.includes('currentScenario') ? ['the current scenario'] : []),
        ...(r.state.includes('quickNotes') ? ['your rules notes'] : []),
        ...(r.state.includes('enemyPortraits') ? ['the enemy portraits'] : []),
      ]
      return `Restored ${parts.join(', ')}.${r.kept ? ` ${r.kept} already on this device ${r.kept === 1 ? 'was' : 'were'} left as they are.` : ''}`
    })

  return (
    <>
      <h3>Move to another device or address</h3>
      <p className="muted">
        A full backup holds your rangers, campaign, current scenario, rules notes, enemy portraits and imported content.
        Restoring adds what is missing and replaces nothing. The file contains content from your books, so keep it to
        yourself. A linked party is not in it: open its invite link again instead.
      </p>
      <div className="importers">
        <button type="button" disabled={busy} onClick={() => void backUp()}>
          Back up everything
        </button>
        <label className="file">
          <span>Restore a full backup (.json)</span>
          <input
            type="file"
            accept=".json,application/json,application/octet-stream,text/plain"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void restore(f)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {message && <p role="status">{message}</p>}
      {restored && (
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Reload to show it
        </button>
      )}
    </>
  )
}
