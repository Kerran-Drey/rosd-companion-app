import { useState } from 'react'
import { earnedXp } from '../engine/campaign.ts'
import { secretFrom } from '../party/crypto.ts'
import type { PartyManager } from '../party/manager.ts'
import { linkOf, type PartyState } from '../party/session.ts'
import { detachXp, settleXp, type RangerRecord } from '../storage/rangers.ts'
import type { CampaignState, CurrentScenario } from '../storage/table.ts'
import { ConfirmButton, Toggle } from './components.tsx'
import type { Party } from './useParty.ts'

const nameOf = (r: RangerRecord) => r.build.name || 'Unnamed ranger'
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function statusText(s: PartyState): string {
  switch (s.status) {
    case 'connecting':
      return 'Connecting…'
    case 'online':
      return `${s.peers <= 1 ? 'Only this device is connected' : `${s.peers} devices connected`}${s.unsent ? ' · saving…' : ''}`
    case 'offline':
      return s.unsent ? 'Offline. Your changes are kept here and sent later.' : 'Offline. You can keep playing.'
    case 'missing':
      return 'This link leads to no party.'
    case 'closed':
      return 'This party moved to a new link.'
    case 'full':
      return 'The party is too large to sync. Remove some portraits.'
  }
}

/** One line under the header, so everyone can see whether their changes arrive. */
export function PartyBar({ party, onOpen }: { party: Party; onOpen: () => void }) {
  const s = party.state
  return (
    <button type="button" className="party-bar" onClick={onOpen}>
      <span className="party-dot" data-status={s.status} aria-hidden />
      <strong>{s.name || 'Linked party'}</strong>
      <span className="muted">{statusText(s)}</span>
    </button>
  )
}

/** Shown instead of a page while the party's content is not on this device yet. */
export function WaitingForParty({ party }: { party: Party }) {
  const s = party.state
  return (
    <section className="stack">
      <h2>Getting the party ready</h2>
      <div className="card">
        {!s.joined ? (
          <p>{statusText(s)}</p>
        ) : s.contentUnreadable ? (
          <p>The party's content was made with a newer version of the app. Close the app everywhere and open it again to update.</p>
        ) : (
          <p>
            You're in the party, but its rules and content are not on this device yet. They come from another player who
            has them. If this takes longer than a few seconds, ask one of them to open the app.
          </p>
        )}
      </div>
    </section>
  )
}

export function PartyPage({
  manager,
  party,
  invite,
  setInvite,
  local,
  onLeft,
  canShare,
}: {
  manager: PartyManager
  party: Party | undefined
  invite: string | undefined
  setInvite: (v: string | undefined) => void
  /** What is on this device outside the party. */
  local: { rangers: RangerRecord[]; campaign: CampaignState; scenario: CurrentScenario }
  onLeft: (table: Awaited<ReturnType<PartyManager['leave']>>) => Promise<void>
  /** This device has rules tables, so a party can play with its content. */
  canShare: boolean
}) {
  const other = invite && invite !== party?.state.link
  return (
    <section className="stack">
      <h2>Linked party</h2>
      {party && other && (
        <div className="card" role="status">
          <p>You opened an invite to another party. A device can be in one party at a time, so leave this one first.</p>
          <button type="button" onClick={() => setInvite(undefined)}>
            Stay in this party
          </button>
        </div>
      )}
      {party ? (
        <Current party={party} local={local} onLeft={onLeft} canShare={canShare} />
      ) : (
        <>
          {invite ? (
            <Invited manager={manager} secret={invite} onDone={() => setInvite(undefined)} />
          ) : (
            <Join manager={manager} />
          )}
          {!invite && <Start manager={manager} local={local} canShare={canShare} />}
        </>
      )}
    </section>
  )
}

const isIos = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

function Invited({ manager, secret, onDone }: { manager: PartyManager; secret: string; onDone: () => void }) {
  const installed = window.matchMedia('(display-mode: standalone)').matches
  return (
    <div className="card">
      <p>
        <strong>You're invited to a party.</strong> You'll see and edit the same ranger sheets, scenario and campaign as
        everyone else. You need no account and no rulebook PDFs.
      </p>
      <p className="muted">Rangers you already have stay on this device. You can bring them along after joining.</p>
      {isIos() && !installed && (
        <p>
          On an iPhone or iPad, the app on your Home Screen keeps its own data. To use the party there, copy this link,
          open the app from the Home Screen and paste it on the Party tab. <CopyButton text={location.href}>Copy link</CopyButton>
        </p>
      )}
      <div className="actions">
        <button type="button" className="primary" onClick={() => void manager.join(secret).then(onDone)}>
          Join party
        </button>
        <button type="button" onClick={onDone}>
          Not now
        </button>
      </div>
    </div>
  )
}

function Join({ manager }: { manager: PartyManager }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        const secret = secretFrom(text)
        if (secret) void manager.join(secret)
        else setError('That is not a complete invite link. Copy all of it and try again.')
      }}
    >
      <h3>Join a party</h3>
      <label>
        Invite link
        <input
          type="text"
          autoComplete="off"
          placeholder="Paste the link you were sent"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(undefined)
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={!text.trim()}>
          Join
        </button>
      </div>
    </form>
  )
}

function Start({
  manager,
  local,
  canShare,
}: {
  manager: PartyManager
  local: { rangers: RangerRecord[]; campaign: CampaignState; scenario: CurrentScenario }
  canShare: boolean
}) {
  const [name, setName] = useState('')
  const [without, setWithout] = useState<string[]>([])
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        void manager.create({
          name: name.trim(),
          campaign: local.campaign,
          scenario: local.scenario,
          rangers: local.rangers.filter((r) => !without.includes(r.id)),
        })
      }}
    >
      <h3>Start a party</h3>
      {!canShare ? (
        <p>Import your rulebook in the Content tab first. The whole party plays with the content of the player who starts it.</p>
      ) : (
        <>
          <p>You get a link to send to your players. Everyone who opens it plays with your content, so only you need the books.</p>
          <label>
            Party name
            <input value={name} placeholder="For example Tuesday group" onChange={(e) => setName(e.target.value)} />
          </label>
          {local.rangers.length > 0 && (
            <div>
              <strong>Rangers to bring</strong>
              {local.rangers.map((r) => (
                <Toggle
                  key={r.id}
                  label={nameOf(r)}
                  checked={!without.includes(r.id)}
                  onChange={(on) => setWithout((w) => (on ? w.filter((x) => x !== r.id) : [...w, r.id]))}
                />
              ))}
            </div>
          )}
          <p className="muted">
            Your campaign log and current scenario come along too. Your imported content goes only to players who open the
            link, encrypted, and is not stored on the server. Anyone with the link can see and change everything in the
            party, so send it only to people you play with.
          </p>
          <div className="actions">
            <button type="submit" className="primary">
              Start party
            </button>
          </div>
        </>
      )}
    </form>
  )
}

function Current({
  party,
  local,
  onLeft,
  canShare,
}: {
  party: Party
  local: { rangers: RangerRecord[]; campaign: CampaignState }
  onLeft: (table: Awaited<ReturnType<PartyManager['leave']>>) => Promise<void>
  canShare: boolean
}) {
  const { manager, session, state: s } = party
  const [keepAll, setKeepAll] = useState(false)
  const [error, setError] = useState<string>()
  const outside = local.rangers.filter((r) => !s.rangers.some((x) => x.id === r.id))
  /** The ranger keeps the XP it had here, and follows the party's log from now on. */
  const bring = (r: RangerRecord) => session.addRanger(settleXp(detachXp(r, earnedXp(local.campaign)), earnedXp(s.campaign)))
  const live = s.joined && s.status !== 'closed' && s.status !== 'missing'

  const leave = (
    <>
      {s.joined && (
        <>
          <p className="muted">
            Rangers you brought or made stay on this device as they are now
            {session.row.started ? ', and so does the campaign' : ''}. The other players keep the party.
          </p>
          <Toggle label="Keep a copy of everyone's rangers" checked={keepAll} onChange={setKeepAll} />
          {s.unsent && <p className="warn">Some of your changes have not reached the others yet. They won't if you leave now.</p>}
        </>
      )}
      <div className="actions wrap">
        <ConfirmButton onConfirm={() => void manager.leave({ keepAll }).then(onLeft).catch((e: unknown) => setError(errorText(e)))}>
          {s.joined ? 'Leave party' : 'Cancel'}
        </ConfirmButton>
      </div>
    </>
  )

  const renew = (label: string) => (
    <ConfirmButton onConfirm={() => void manager.renewLink().catch((e: unknown) => setError(errorText(e)))}>{label}</ConfirmButton>
  )

  if (!live) {
    return (
      <div className="card">
        <p role="status">{statusText(s)}</p>
        {s.status === 'missing' && <p>Check that you copied the whole link, or ask for a new one.</p>}
        {s.status === 'closed' && (
          <p>
            Ask the other players for the new link, leave here, and join with it.
            {s.joined && ' If nobody has it any more, you can go on with the copy on this device under a new link of your own.'}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {s.status === 'closed' && s.joined && <div className="actions">{renew('Go on with my copy')}</div>}
        {leave}
      </div>
    )
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="card">
        <label>
          Party name
          <input value={s.name} onChange={(e) => session.setName(e.target.value)} />
        </label>
        <p role="status">
          <span className="party-dot" data-status={s.status} aria-hidden /> {statusText(s)}
        </p>
      </div>

      <div className="card">
        <h3>Invite players</h3>
        <p>Send this link to the people you play with. Anyone who has it can see and change everything in the party.</p>
        <input aria-label="Invite link" readOnly value={linkOf(s)} onFocus={(e) => e.target.select()} />
        <div className="actions wrap">
          <CopyButton text={linkOf(s)} primary>
            Copy link
          </CopyButton>
          {typeof navigator.share === 'function' && (
            <button type="button" onClick={() => void navigator.share({ title: s.name || 'Linked party', url: linkOf(s) }).catch(() => {})}>
              Share
            </button>
          )}
          {renew('Replace link')}
        </div>
        <p className="muted">Replace the link if it reached the wrong person. The old one stops working, and every player needs the new one.</p>
      </div>

      <div className="card">
        <h3>Rangers</h3>
        <p>{s.rangers.length ? `In the party: ${s.rangers.map(nameOf).join(', ')}.` : 'No rangers in the party yet.'}</p>
        {outside.length > 0 && (
          <>
            <p>Only on this device:</p>
            <ul className="packs">
              {outside.map((r) => (
                <li key={r.id}>
                  <strong>{nameOf(r)}</strong>
                  <button type="button" onClick={() => bring(r)}>
                    Bring to the party
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="card">
        <h3>Rules and content</h3>
        {s.sharesContent ? (
          <p>The party plays with the content on this device. If you add a book in the Content tab, everyone gets it.</p>
        ) : (
          <>
            <p>
              The party plays with another player's content.
              {s.partsMissing > 0 &&
                ` ${s.content ? 'An update' : 'It'} is still on its way: a player who has it needs to have the app open.`}
            </p>
            {canShare && (
              <div className="actions">
                <ConfirmButton onConfirm={() => session.shareOwnContent()}>Use my content for the party</ConfirmButton>
              </div>
            )}
          </>
        )}
      </div>

      <div className="card">
        <h3>Leave</h3>
        {leave}
      </div>
    </>
  )
}

function CopyButton({ text, primary, children }: { text: string; primary?: boolean; children: string }) {
  const [done, setDone] = useState<string>()
  return (
    <button
      type="button"
      className={primary ? 'primary' : undefined}
      onClick={() =>
        void navigator.clipboard
          .writeText(text)
          .then(() => setDone('Copied'))
          .catch(() => setDone('Select the link to copy it'))
      }
    >
      {done ?? children}
    </button>
  )
}
