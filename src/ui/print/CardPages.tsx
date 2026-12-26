import { useLayoutEffect, useRef, useState } from 'react'
import { PAGE_SIDE, packCards, type CardSpan, type PrintCard } from '../../print/cards.ts'
import { GameCard } from '../GameCard.tsx'

const CARD_MM = { width: 63, height: 88 }

interface CardLayout extends CardSpan {
  /** Text size in points. */
  size: number
  /** Height of the text on a folding card's front, in pixels. */
  frontHeight?: number
}

const TEXT_SIZES = [8.5, 8, 7.5, 7, 6.5]
const at = (cols: number, rows: number, sizes: number[]): CardLayout[] => sizes.map((size) => ({ cols, rows, size }))

/**
 * Layouts to try in turn. A text always stays on one card: when it is too
 * long at the smallest readable size, the card gets a second half with the
 * rest of the text, which folds behind the first. Only a text too long for a whole page gets smaller than that.
 */
const LAYOUTS: CardLayout[] = [
  ...at(1, 1, TEXT_SIZES),
  ...at(2, 1, TEXT_SIZES),
  ...at(2, 2, TEXT_SIZES),
  ...at(PAGE_SIDE, PAGE_SIDE, [...TEXT_SIZES, 6, 5, 4, 3]),
]

const classes = (l: CardLayout) => (l.cols > 1 ? `folds cols-${l.cols}` : '')

/** Playing-card sized cards (63 × 88 mm), nine to a page, with shared edges to cut along. */
export function CardPages({ cards }: { cards: PrintCard[] }) {
  const measure = useRef<HTMLDivElement>(null)
  const [layouts, setLayouts] = useState<CardLayout[]>()

  useLayoutEffect(() => {
    if (measure.current) setLayouts([...measure.current.children].map((el) => layOut(el as HTMLElement)))
    // The cards are a snapshot of the moment the player pressed print.
    // oxlint-disable-next-line exhaustive-deps
  }, [])

  if (!layouts)
    return (
      <div ref={measure}>
        {cards.map((card, n) => (
          <GameCard key={n} card={card} />
        ))}
      </div>
    )
  const places = packCards(layouts)
  const pages = Math.max(0, ...places.map((p) => p.page + 1))
  return Array.from({ length: pages }, (_, page) => (
    <div key={page} className="print-page print-cards">
      {cards.map((card, n) => {
        const { col, row, page: on } = places[n]
        const l = layouts[n]
        return (
          on === page && (
            <GameCard
              key={n}
              card={card}
              className={classes(l)}
              style={{ gridColumn: `${col + 1} / span ${l.cols}`, gridRow: `${row + 1} / span ${l.rows}` }}
              textSize={`${l.size}pt`}
              textHeight={l.frontHeight}
            />
          )
        )
      })}
    </div>
  ))
}

/** The first layout in which all of the card's text shows. */
function layOut(el: HTMLElement): CardLayout {
  const body = el.querySelector<HTMLElement>('.gc-body')!
  const base = el.className
  const fits = (l: CardLayout) => {
    el.className = `${base} ${classes(l)}`
    el.style.width = `${l.cols * CARD_MM.width}mm`
    el.style.height = `${l.rows * CARD_MM.height}mm`
    body.style.fontSize = `${l.size}pt`
    body.style.setProperty('--text-height', l.cols > 1 ? `${frontHeight(el, body)}px` : '')
    // On a folding card the whole card is set in columns, and what does not fit runs off to the side.
    return l.cols > 1 ? el.scrollWidth <= el.clientWidth + 1 : body.scrollHeight <= body.clientHeight
  }
  const found = LAYOUTS.find(fits) ?? LAYOUTS[LAYOUTS.length - 1]
  if (found.cols === 1) return found
  fits(found)
  return { ...found, frontHeight: frontHeight(el, body) }
}

/** The height of the whole lines of text that fit in the first column of a folding card. */
function frontHeight(el: HTMLElement, body: HTMLElement): number {
  const start = body.getClientRects()[0].top - el.getBoundingClientRect().top
  const line = parseFloat(getComputedStyle(body).lineHeight)
  return Math.floor((el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom) - start) / line) * line
}
