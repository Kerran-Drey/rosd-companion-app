import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { dropIndex, moved } from './order.ts'

/** How close to the edge of the screen a drag scrolls the page, and how fast at most, in pixels per frame. */
const EDGE = 72
const MAX_SCROLL = 14

interface Drag {
  id: string
  from: number
  /** The list when the drag started. */
  ids: string[]
  /** Item positions on the page when the drag started. */
  tops: number[]
  heights: number[]
  startY: number
  clientY: number
}

/**
 * Lets the player drag the items of a vertical list by a handle, with a mouse,
 * pen or finger, or move them with the arrow keys while the handle has focus.
 * The items only shift on screen until the drop, which calls `onReorder` once.
 */
export function useDragOrder(ids: string[], onReorder: (ids: string[]) => void, onMoved?: (id: string, place: number) => void) {
  const items = useRef(new Map<string, HTMLElement>())
  const handles = useRef(new Map<string, HTMLElement>())
  const drag = useRef<Drag>(undefined)
  const frame = useRef(0)
  const refocus = useRef<string>(undefined)
  const [shown, setShown] = useState<{ id: string; from: number; to: number; dy: number; pitch: number }>()

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current)
    drag.current = undefined
    setShown(undefined)
  }, [])

  // A list that changes under the drag, such as in a linked party, ends it.
  const key = ids.join('\n')
  useEffect(() => stop, [key, stop])

  // Moving an item in the page can take the focus from its handle.
  useLayoutEffect(() => {
    if (refocus.current !== undefined) handles.current.get(refocus.current)?.focus()
    refocus.current = undefined
  }, [key])

  /** Where the dragged item is now, and where it would land. */
  function position(d: Drag) {
    const last = d.ids.length - 1
    const min = d.tops[0] - d.tops[d.from]
    const max = d.tops[last] + d.heights[last] - d.heights[d.from] - d.tops[d.from]
    const dy = Math.min(max, Math.max(min, d.clientY + window.scrollY - d.startY))
    return { dy, to: dropIndex(d.tops, d.heights, d.from, dy) }
  }

  function show() {
    const d = drag.current
    if (!d) return
    const gap = d.tops[1] - d.tops[0] - d.heights[0]
    setShown({ id: d.id, from: d.from, pitch: d.heights[d.from] + gap, ...position(d) })
  }

  function scrollAtEdge() {
    const d = drag.current
    if (!d) return
    const over = d.clientY < EDGE ? d.clientY - EDGE : Math.max(0, d.clientY - (window.innerHeight - EDGE))
    if (over) {
      const before = window.scrollY
      window.scrollBy(0, Math.max(-1, Math.min(1, over / EDGE)) * MAX_SCROLL)
      if (window.scrollY !== before) show()
    }
    frame.current = requestAnimationFrame(scrollAtEdge)
  }

  function start(id: string, e: PointerEvent<HTMLElement>) {
    if (e.button !== 0 || !e.isPrimary || drag.current || ids.length < 2) return
    const rects = ids.map((i) => items.current.get(i)!.getBoundingClientRect())
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id,
      from: ids.indexOf(id),
      ids,
      tops: rects.map((r) => r.top + window.scrollY),
      heights: rects.map((r) => r.height),
      startY: e.clientY + window.scrollY,
      clientY: e.clientY,
    }
    show()
    frame.current = requestAnimationFrame(scrollAtEdge)
  }

  function move(id: string, list: string[], from: number, to: number) {
    onReorder(moved(list, from, to))
    onMoved?.(id, to + 1)
  }

  function drop() {
    const d = drag.current
    if (!d) return
    const { to } = position(d)
    stop()
    if (to !== d.from) move(d.id, d.ids, d.from, to)
  }

  function onKeyDown(id: string, e: KeyboardEvent) {
    if (drag.current) {
      if (e.key === 'Escape') stop()
      return
    }
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!step) return
    e.preventDefault()
    const from = ids.indexOf(id)
    const to = from + step
    if (to < 0 || to >= ids.length) return
    refocus.current = id
    move(id, ids, from, to)
  }

  const ref = (map: Map<string, HTMLElement>, id: string) => (el: HTMLElement | null) => {
    if (el) map.set(id, el)
    else map.delete(id)
  }

  function style(id: string): CSSProperties | undefined {
    if (!shown) return undefined
    if (id === shown.id) return { transform: `translateY(${shown.dy}px)` }
    const i = ids.indexOf(id)
    if (i > shown.from && i <= shown.to) return { transform: `translateY(${-shown.pitch}px)` }
    if (i < shown.from && i >= shown.to) return { transform: `translateY(${shown.pitch}px)` }
    return undefined
  }

  return {
    dragging: shown?.id,
    item: (id: string) => ({ ref: ref(items.current, id), style: style(id) }),
    handle: (id: string) => ({
      ref: ref(handles.current, id),
      onPointerDown: (e: PointerEvent<HTMLElement>) => start(id, e),
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!drag.current) return
        drag.current.clientY = e.clientY
        show()
      },
      onPointerUp: drop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      onKeyDown: (e: KeyboardEvent) => onKeyDown(id, e),
    }),
  }
}
