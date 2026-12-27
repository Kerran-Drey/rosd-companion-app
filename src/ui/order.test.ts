import { describe, expect, it } from 'vitest'
import { dropIndex, inOrder, mergeOrder, moved } from './order.ts'

const list = (...ids: string[]) => ids.map((id) => ({ id }))

describe('ranger order', () => {
  it('moves an entry up and down', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
  })

  it('leaves the list alone until the player arranges it, and puts new entries first after that', () => {
    expect(inOrder(list('b', 'a'), [])).toEqual(list('b', 'a'))
    expect(inOrder(list('new2', 'a', 'new1', 'b'), ['b', 'gone', 'a'])).toEqual(list('new2', 'new1', 'b', 'a'))
  })

  it('keeps the places of entries that are not on screen', () => {
    expect(mergeOrder(['a', 'x', 'b', 'y'], ['b', 'a'])).toEqual(['b', 'x', 'a', 'y'])
    const next = mergeOrder(['a', 'x', 'b'], ['b', 'new', 'a'])
    expect(next.filter((id) => id !== 'x')).toEqual(['b', 'new', 'a'])
    expect([...next].sort()).toEqual(['a', 'b', 'new', 'x'])
  })

  it('drops an item past the neighbours whose middle it crossed', () => {
    const tops = [0, 110, 220]
    const heights = [100, 100, 100]
    expect(dropIndex(tops, heights, 0, 50)).toBe(0)
    expect(dropIndex(tops, heights, 0, 70)).toBe(1)
    expect(dropIndex(tops, heights, 0, 220)).toBe(2)
    expect(dropIndex(tops, heights, 2, -70)).toBe(1)
    expect(dropIndex(tops, heights, 2, -220)).toBe(0)
  })
})
