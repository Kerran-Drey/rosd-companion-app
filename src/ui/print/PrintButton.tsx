import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './print.css'

const FONTS = ["400 8pt 'Merriweather'", "italic 400 8pt 'Merriweather'", "700 8pt 'Merriweather'", "700 8pt 'Playfair Display'"]

/**
 * Opens the device's print dialog, where the player picks "Save as PDF" or a
 * printer. `render` gives the pages, which are only on the page while printing.
 */
export function PrintButton({
  label = 'Print to PDF',
  title,
  style,
  disabled,
  render,
}: {
  label?: string
  /** Suggested file name. */
  title: string
  /** Theme variables for the pages. */
  style?: CSSProperties
  disabled?: boolean
  render: () => ReactNode
}) {
  const [printing, setPrinting] = useState(false)
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setPrinting(true)}>
        {label}
      </button>
      {printing &&
        createPortal(
          <PrintJob title={title} style={style} onDone={() => setPrinting(false)}>
            {render()}
          </PrintJob>,
          document.body,
        )}
    </>
  )
}

function PrintJob({ title, style, onDone, children }: { title: string; style?: CSSProperties; onDone: () => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const [fontsReady, setFontsReady] = useState(false)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })

  // Cards measure their text, so the fonts have to be there before they render.
  useEffect(() => {
    let live = true
    void Promise.allSettled(FONTS.map((f) => document.fonts.load(f))).then(() => live && setFontsReady(true))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!fontsReady) return
    let live = true
    const appTitle = document.title
    const finish = () => done.current()
    const images = [...(root.current?.querySelectorAll('img') ?? [])]
    void Promise.allSettled(images.map((i) => i.decode())).then(() => {
      if (!live) return
      document.title = title
      document.body.classList.add('printing')
      window.print()
      // Phones return from print() before the dialog closes, and may lay the pages out again when the
      // paper size changes. So the pages stay until the player is back in the app and touches it.
      window.addEventListener('pointerdown', finish, { capture: true })
      window.addEventListener('keydown', finish, { capture: true })
    })
    return () => {
      live = false
      document.title = appTitle
      document.body.classList.remove('printing')
      window.removeEventListener('pointerdown', finish, { capture: true })
      window.removeEventListener('keydown', finish, { capture: true })
    }
  }, [fontsReady, title])

  return (
    <div ref={root} className="print-root" style={style} aria-hidden="true">
      {/* Only while printing: pages bring their own margins, which also keeps the browser's header and footer off. */}
      <style>{'@page { margin: 0 }'}</style>
      {fontsReady && children}
    </div>
  )
}
