import { useLayoutEffect, useRef, useState } from 'react'
import { chunk, healthRows, largestFitting, type PrintCard } from '../../print/cards.ts'
import { STAT_KEYS, STAT_LABELS } from '../../engine/types.ts'
import { fmt } from '../util.ts'
import { Boxes } from './Boxes.tsx'

const CARDS_PER_PAGE = 9
/** Text sizes to try, in points. Text that is too long for the smallest goes on to another card. */
const TEXT_SIZES = [8.5, 8, 7.5, 7, 6.5]
const HEALTH_BOXES_PER_ROW = 20
const HEALTH_ROWS = 4

const trackerRows = (card: PrintCard) => healthRows(card.enemy?.stats.health ?? null, HEALTH_BOXES_PER_ROW, HEALTH_ROWS)

interface CardPart {
  card: PrintCard
  text: string
  size: number
  /** Rows of health boxes, one per figure. */
  rows: number
  /** 0 for the card itself, then 1, 2… for the ones its text runs on to. */
  part: number
  parts: number
}

/** Playing-card sized cards (63 × 88 mm), nine to a page, with shared edges to cut along. */
export function CardPages({ cards }: { cards: PrintCard[] }) {
  const measure = useRef<HTMLDivElement>(null)
  const [parts, setParts] = useState<CardPart[]>()

  useLayoutEffect(() => {
    if (measure.current) setParts(layOut(cards, [...measure.current.children] as HTMLElement[]))
    // The cards are a snapshot of the moment the player pressed print.
    // oxlint-disable-next-line exhaustive-deps
  }, [])

  if (!parts)
    return (
      <div ref={measure}>
        {cards.flatMap((card, n) =>
          [0, 1].map((part) => <Card key={`${n}-${part}`} card={card} text={card.text} size={TEXT_SIZES[0]} rows={trackerRows(card)} part={part} parts={2} />),
        )}
      </div>
    )
  return chunk(parts, CARDS_PER_PAGE).map((page, n) => (
    <div key={n} className="print-page print-cards">
      {page.map((p, k) => (
        <Card key={k} {...p} />
      ))}
    </div>
  ))
}

/**
 * Pick each card's text size. Long text takes the place of health rows, down to one, before it runs on to
 * another card. `probes` holds a first and a follow-on card for each.
 */
function layOut(cards: PrintCard[], probes: HTMLElement[]): CardPart[] {
  return cards.flatMap((card, n) => {
    const out: Omit<CardPart, 'parts'>[] = []
    let rest = card.text
    do {
      const probe = probes[n * 2 + Math.min(out.length, 1)]
      const box = probe.querySelector<HTMLElement>('.pc-text')!
      const trackers = [...probe.querySelectorAll<HTMLElement>('.pc-health .boxes')]
      const fits = (text: string, size: number, rows = trackers.length) => {
        trackers.forEach((t, k) => (t.style.display = k < rows ? '' : 'none'))
        box.style.fontSize = `${size}pt`
        box.textContent = text
        return box.scrollHeight <= box.clientHeight
      }
      const smallest = TEXT_SIZES[TEXT_SIZES.length - 1]
      const fewer = Array.from({ length: Math.max(0, trackers.length - 1) }, (_, k) => ({ size: smallest, rows: trackers.length - 1 - k }))
      const whole = [...TEXT_SIZES.map((size) => ({ size, rows: trackers.length })), ...fewer].find((o) => fits(rest, o.size, o.rows))
      if (whole) {
        out.push({ card, text: rest, ...whole, part: out.length })
        break
      }
      const words = rest.split(/(?<=\s)/)
      // At least one word a card, so that this always ends.
      const count = Math.max(1, largestFitting(words.length, (k) => fits(words.slice(0, k).join(''), smallest)))
      out.push({ card, text: words.slice(0, count).join('').trimEnd(), size: smallest, rows: trackers.length, part: out.length })
      rest = words.slice(count).join('')
    } while (rest)
    return out.map((p) => ({ ...p, parts: out.length }))
  })
}

function Card({ card, text, size, rows, part, parts }: CardPart) {
  const { enemy } = card
  const health = enemy?.stats.health ?? 0
  const first = part === 0
  return (
    <article className="print-card">
      <header>
        {first && card.portrait && <img src={card.portrait} alt="" />}
        <h3>
          {card.name}
          {card.count && ` ×${card.count}`}
        </h3>
      </header>
      {first && enemy && (
        <table className="cs-stats">
          <thead>
            <tr>
              {STAT_KEYS.map((k) => (
                <th key={k}>{STAT_LABELS[k]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {STAT_KEYS.map((k) => {
                const v = enemy.stats[k]
                return <td key={k}>{v === null ? '–' : fmt(v)}</td>
              })}
            </tr>
          </tbody>
        </table>
      )}
      <p className="pc-kind">{first ? [card.kind, ...(card.tags ?? [])].filter(Boolean).join(' · ') : 'continued'}</p>
      <p className="pc-text" style={{ fontSize: `${size}pt` }}>
        {text}
      </p>
      {first && card.uses && (
        <div className="pc-track">
          Uses <Boxes count={card.uses} />
        </div>
      )}
      {first && rows > 0 && (
        <div className="pc-track pc-health">
          <span>Health{rows > 1 && ', one row per figure'}</span>
          {Array.from({ length: rows }, (_, n) => (
            <Boxes key={n} count={health} />
          ))}
        </div>
      )}
      <footer>
        <span>{card.owner}</span>
        <span>
          {[first && enemy && enemy.xp !== null && `${fmt(enemy.xp)} XP`, parts > 1 && `${part + 1}/${parts}`].filter(Boolean).join(' · ')}
        </span>
      </footer>
    </article>
  )
}
