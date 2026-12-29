import { useState } from 'react'
import { earnedXp } from '../engine/campaign.ts'
import { secretFrom } from '../party/crypto.ts'
import type { PartyManager } from '../party/manager.ts'
import { linkOf, type Contribution, type PartyState } from '../party/session.ts'
import { detachXp, settleXp, type RangerRecord } from '../storage/rangers.ts'
import type { CampaignState, CurrentScenario } from '../storage/table.ts'
import { ConfirmButton, Toggle } from './components.tsx'
import type { Party } from './useParty.ts'

const nameOf = (r: RangerRecord) => r.build.name || 'Unnamed ranger'
const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : undefined)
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

/** Shown instead of a page until the party's data arrived. */
export function WaitingForParty({ party }: { party: Party }) {
  return (
    <section className="stack">
      <h2>Getting the party ready</h2>
      <div className="card">
        <p>{statusText(party.state)}</p>
      </div>
    </section>
  )
}

/** What this device lacks to show everything the party uses. */
export function MissingContent({ party, onImport }: { party: Party; onImport: () => void }) {
  const { content, missingBooks, library } = party
  const rules = library.library.rules
  const from = new Map<string, string[]>()
  let unnamed = 0
  for (const { label } of content.missing) {
    if (label) from.set(label.book, [...(from.get(label.book) ?? []), label.name])
    else unnamed++
  }
  if (rules && !missingBooks.length && !from.size && !unnamed) return null
  return (
    <div className="card" role="status">
      <strong>{rules ? 'Some content is not on this device' : 'Add your rulebook'}</strong>
      <p>
        Every player imports their own books, and linked parties do not pass book content on.
        {!rules && ' Import your rulebook PDF to see the sheets and rules here.'}
      </p>
      {missingBooks.length > 0 && <p>This party plays with {missingBooks.join(' and ')}.</p>}
      {from.size > 0 && (
        <details>
          <summary>{[...from.values()].flat().length} entries in use that you don't have</summary>
          <ul>
            {[...from].map(([book, names]) => (
              <li key={book}>
                {book}: {names.sort().join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
      {unnamed > 0 && <p>{unnamed} more {unnamed === 1 ? 'entry' : 'entries'} in use {unnamed === 1 ? 'is' : 'are'} not on this device.</p>}
      {rules && <p className="warn">Until you import them, numbers that depend on them can be wrong here.</p>}
      <div className="actions">
        <button type="button" className="primary" onClick={onImport}>
          Go to Content
        </button>
      </div>
    </div>
  )
}

export function PartyPage({
  manager,
  party,
  invite,
  setInvite,
  local,
  onLeft,
  contribution,
  onImport,
}: {
  manager: PartyManager
  party: Party | undefined
  invite: string | undefined
  setInvite: (v: string | undefined) => void
  /** What is on this device outside the party. */
  local: { rangers: RangerRecord[]; campaign: CampaignState; scenario: CurrentScenario }
  onLeft: (table: Awaited<ReturnType<PartyManager['leave']>>) => Promise<void>
  /** What the player made on this device. */
  contribution: Contribution
  onImport: () => void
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
        <Current party={party} local={local} onLeft={onLeft} onImport={onImport} />
      ) : (
        <>
          {invite ? (
            <Invited manager={manager} secret={invite} onDone={() => setInvite(undefined)} />
          ) : (
            <Join manager={manager} />
          )}
          {!invite && <Start manager={manager} local={local} contribution={contribution} />}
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
        everyone else. You need no account, but you do need your own rulebook PDFs. Import them in the Content tab.
      </p>
      <p className="muted">Rangers and homebrew you already have stay on this device. You can bring them along after joining.</p>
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
  contribution,
}: {
  manager: PartyManager
  local: { rangers: RangerRecord[]; campaign: CampaignState; scenario: CurrentScenario }
  contribution: Contribution
}) {
  const [name, setName] = useState('')
  const [without, setWithout] = useState<string[]>([])
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        void manager.create({
          ...contribution,
          name: name.trim(),
          campaign: local.campaign,
          scenario: local.scenario,
          rangers: local.rangers.filter((r) => !without.includes(r.id)),
        })
      }}
    >
      <h3>Start a party</h3>
      <p>You get a link to send to your players. Everyone who opens it imports their own rulebook PDFs and shares the rest.</p>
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
        Your campaign log, current scenario, homebrew, changes to imported entries, rule notes and enemy portraits come
        along too. Your books stay on this device. Anyone with the link can see and change everything in the party, so
        send it only to people you play with.
      </p>
      <div className="actions">
        <button type="submit" className="primary">
          Start party
        </button>
      </div>
    </form>
  )
}

function Current({
  party,
  local,
  onLeft,
  onImport,
}: {
  party: Party
  local: { rangers: RangerRecord[]; campaign: CampaignState }
  onLeft: (table: Awaited<ReturnType<PartyManager['leave']>>) => Promise<void>
  onImport: () => void
}) {
  const { manager, session, state: s, notShared, content } = party
  const [keepAll, setKeepAll] = useState(false)
  const [error, setError] = useState<string>()
  const outside = local.rangers.filter((r) => !s.rangers.some((x) => x.id === r.id))
  /** The ranger keeps the XP it had here, and follows the party's log from now on. */
  const bring = (r: RangerRecord) => {
    party.bring([r])
    session.addRanger(settleXp(detachXp(r, earnedXp(local.campaign)), earnedXp(s.campaign)))
  }
  const extras = [
    count(notShared.entries, 'homebrew entry', 'homebrew entries'),
    count(notShared.changed, 'change to an imported entry', 'changes to imported entries'),
    count(notShared.notes, 'rule note'),
    count(notShared.portraits, 'enemy portrait'),
  ].filter((x) => !!x)
  const live = s.joined && s.status !== 'closed' && s.status !== 'missing'

  const leave = (
    <>
      {s.joined && (
        <>
          <p className="muted">
            Rangers you brought or made stay on this device as they are now
            {session.row.started ? ', and so do the campaign, homebrew, changes, rule notes and portraits' : ', and so does the homebrew the players made'}.
            The other players keep the party.
          </p>
          <Toggle label="Keep a copy of everyone's rangers" checked={keepAll} onChange={setKeepAll} />
          {s.unsent && <p className="warn">Some of your changes have not reached the others yet. They won't if you leave now.</p>}
        </>
      )}
      <div className="actions wrap">
        <ConfirmButton onConfirm={() => void party.leave({ keepAll }).then(onLeft).catch((e: unknown) => setError(errorText(e)))}>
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

      <MissingContent party={party} onImport={onImport} />

      <div className="card">
        <h3>Content</h3>
        <p>
          Homebrew, changes to imported entries, rule notes and enemy portraits belong to the whole party. Every player can
          edit them in the Content and Rules tabs. The books stay on each player's own device.
        </p>
        {content.unfit.length > 0 && (
          <p className="warn">
            Another player changed the text of {content.unfit.join(', ')}, but your book has other wording there, so you see
            your book's text.
          </p>
        )}
        {extras.length > 0 && (
          <>
            <p>Only on this device: {extras.join(', ')}.</p>
            <div className="actions">
              <button type="button" onClick={() => party.bring()}>
                Add to the party
              </button>
            </div>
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
