import type { CSSProperties } from 'react'
import { STAT_KEYS, STAT_LABELS } from '../engine/types.ts'
import type { PrintCard } from '../print/cards.ts'
import { Boxes } from './print/Boxes.tsx'
import { fmt } from './util.ts'

/** One card: an enemy, ability, spell or piece of gear. The same on screen and in print. */
export function GameCard({
  card,
  className = '',
  style,
  textSize,
  textHeight,
}: {
  card: PrintCard
  className?: string
  style?: CSSProperties
  textSize?: string
  /** In pixels, for text set in columns: how much of it is next to or above the portrait. */
  textHeight?: number
}) {
  const { enemy } = card
  const kind = [card.kind, ...(card.tags ?? [])].filter(Boolean).join(' · ')
  return (
    <article className={`game-card tone-${card.tone} ${card.portrait ? 'has-portrait' : ''} ${className}`} style={style}>
      <h3>
        {card.name}
        {card.count && ` ×${card.count}`}
      </h3>
      {enemy && (
        <table className="cs-stats">
          <thead>
            <tr>
              {STAT_KEYS.map((k) => (
                <th key={k} scope="col">
                  {STAT_LABELS[k]}
                </th>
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
      {kind && <p className="gc-kind">{kind}</p>}
      <div className="gc-body" style={{ fontSize: textSize, '--text-height': textHeight && `${textHeight}px` } as CSSProperties}>
        <div className="gc-text">
          {card.portrait && <span className="gc-keep-free" />}
          <p>{card.text}</p>
        </div>
      </div>
      {card.portrait && <img className="gc-portrait" src={card.portrait} alt="" />}
      {card.uses && (
        <div className="gc-uses">
          Uses <Boxes count={card.uses} />
        </div>
      )}
      <footer className="gc-foot">
        <span>{card.owner}</span>
        <span>{enemy && enemy.xp !== null && `${fmt(enemy.xp)} XP`}</span>
      </footer>
    </article>
  )
}
