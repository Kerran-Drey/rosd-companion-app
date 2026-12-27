// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { buildLibrary } from '../../content/library.ts'
import { computeRanger } from '../../engine/ranger.ts'
import { newRanger, type RangerRecord } from '../../storage/rangers.ts'
import { testRules } from '../../test/fixtures.ts'
import { LevelsView } from './LevelsView.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function ranger(): RangerRecord {
  const r = newRanger('First')
  return { ...r, build: { ...r.build, levels: [{ kind: 'skills', skills: { climb: 2 } }, { kind: 'stats', stat: 'fight' }] } }
}

function show(record: RangerRecord) {
  const lib = buildLibrary([])
  const sheet = computeRanger(record.build, { players: 1, campaignXp: 0 }, lib, testRules)
  return render(<LevelsView {...{ record, sheet, lib, logXp: 0 }} rules={testRules} setRecord={() => {}} setBuild={() => {}} />)
}

const head = (level: number) => screen.getByRole('button', { name: new RegExp(`^Level ${level}\\b`) })
const choice = (level: number) => screen.queryByRole('combobox', { name: `Level ${level} choice` })

describe('LevelsView', () => {
  it('collapses one level to a line with its choice, and opens it again', () => {
    show(ranger())
    expect(head(1).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(head(1))
    expect(head(1).getAttribute('aria-expanded')).toBe('false')
    expect(choice(1)).toBeNull()
    expect(screen.getByText(/^Climb \+2/)).toBeTruthy()
    expect(choice(2)).not.toBeNull()
    fireEvent.click(head(1))
    expect(choice(1)).not.toBeNull()
  })

  it('remembers collapsed levels for that ranger only', () => {
    const first = ranger()
    show(first)
    fireEvent.click(head(2))
    cleanup()
    show(first)
    expect(choice(2)).toBeNull()
    cleanup()
    show(ranger())
    expect(choice(2)).not.toBeNull()
  })
})
