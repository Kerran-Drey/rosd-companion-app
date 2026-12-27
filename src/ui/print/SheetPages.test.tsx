// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { buildLibrary } from '../../content/library.ts'
import { newCompanion, newRanger } from '../../storage/rangers.ts'
import { testRules } from '../../test/fixtures.ts'
import { AllPages } from './SheetPages.tsx'

describe('AllPages', () => {
  it('prints each ranger followed by their companions, in their own colours', () => {
    const first = { ...newRanger('First'), theme: 'crimson', companions: [newCompanion('c1', 'Alpha'), { ...newCompanion('c2', 'Beta'), theme: 'teal' }] }
    const second = { ...newRanger('Second'), companions: [newCompanion('c1', 'Gamma')] }
    const { container } = render(<AllPages rangers={[first, second]} lib={buildLibrary([])} rules={testRules} logXp={0} />)
    const sets = [...container.querySelectorAll<HTMLElement>('.print-set')]
    expect(sets.map((s) => s.querySelector('.cs-name')?.textContent)).toEqual(['First', 'Alpha', 'Beta', 'Second', 'Gamma'].map((n) => expect.stringContaining(n)))
    const colours = sets.map((s) => s.style.getPropertyValue('--theme-accent-light'))
    expect(colours[1]).toBe(colours[0])
    expect(colours[2]).not.toBe(colours[0])
  })
})
