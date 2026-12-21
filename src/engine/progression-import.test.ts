import { describe, expect, it } from 'vitest'
import { progressionFromQuickRules, progressionFromRows } from './progression-import.ts'

describe('progression table from quick rules', () => {
  // Invented wording and numbers in the shape of a sheet's table.
  const rows = [
    ['A note about earning points.'],
    ['Points', 'Reward'],
    ['4', 'gain 2 Health'],
    ['8', 'Choose: +1 Fight or +1 Shoot'],
    ['12', 'gain +3 to one Skill (Maximum of +9)'],
    ['16', 'gain +1 Will'],
    ['20', 'Choose one Heroic Ability'],
    ['24', 'something unreadable'],
  ]

  it('reads rewards written in words', () => {
    expect(progressionFromRows(rows)).toEqual([
      { points: 4, reward: 'health', amount: 2 },
      { points: 8, reward: 'fightOrShoot', amount: 1 },
      { points: 12, reward: 'skill', amount: 3, max: 9 },
      { points: 16, reward: 'will', amount: 1 },
      { points: 20, reward: 'heroicAbility', amount: 1 },
    ])
  })

  it('finds the companion progression box among quick rules', () => {
    const q = (title: string) => ({ id: title, section: '', title, body: '', rows, source: { pack: 'p' } })
    expect(progressionFromQuickRules([q('Movement'), q('Progress of companions')])?.length).toBe(5)
    expect(progressionFromQuickRules([q('Movement')])).toBeUndefined()
  })
})
