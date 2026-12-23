import { useCallback, useEffect, useState } from 'react'
import type { ContentPack } from '../content/schema.ts'
import type { BookImport } from '../pdf/import-book.ts'
import { applyReview, compareWithLibrary, type Difference, type ReviewEdits } from '../pdf/review.ts'
import { holdReload } from './app-update.ts'
import { counts } from './labels.ts'
import type { LibraryState } from './useLibrary.ts'

export type ImportStep =
  | { step: 'pick'; message?: string; failed?: boolean }
  | { step: 'read'; done: number; total: number }
  | { step: 'review'; book: BookImport; differences: Difference[]; edits: ReviewEdits; saving?: boolean; error?: string }

export interface PdfImportState {
  step: ImportStep
  read: (file: File) => Promise<void>
  edit: (f: (e: ReviewEdits) => ReviewEdits) => void
  save: () => Promise<void>
  cancel: () => void
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * The import of a rulebook PDF. It belongs to the app, not to the Content tab,
 * so that a book that is being read or checked is still there after a look at
 * another tab.
 */
export function usePdfImport(state: LibraryState): PdfImportState {
  const [step, setStep] = useState<ImportStep>({ step: 'pick' })

  const active = step.step !== 'pick'
  useEffect(() => (active ? holdReload() : undefined), [active])

  async function read(file: File) {
    setStep({ step: 'read', done: 0, total: 0 })
    try {
      // pdf.js and the book reader are only loaded when they are needed.
      const [{ readPdfFile }, { importBook }] = await Promise.all([import('../pdf/open-pdf.ts'), import('../pdf/import-book.ts')])
      const pages = await readPdfFile(file, (done, total) => setStep({ step: 'read', done, total }))
      const book = await importBook(pages, { library: state.library })
      setStep({
        step: 'review',
        book,
        differences: compareWithLibrary(book.pack, state.library),
        edits: { leaveOut: new Set(), stats: new Map() },
      })
    } catch (e) {
      setStep({ step: 'pick', failed: true, message: `Could not import ${file.name}: ${messageOf(e)}` })
    }
  }

  const edit = useCallback((f: (e: ReviewEdits) => ReviewEdits) => {
    setStep((s) => (s.step === 'review' ? { ...s, edits: f(s.edits) } : s))
  }, [])

  async function save() {
    if (step.step !== 'review' || step.saving) return
    setStep({ ...step, saving: true, error: undefined })
    try {
      const saved: ContentPack = await state.save(applyReview(step.book.pack, step.edits))
      setStep({ step: 'pick', message: `Saved ${step.book.recipe.label}: ${counts(saved)}.` })
    } catch (e) {
      setStep({ ...step, saving: false, error: `Nothing was saved: ${messageOf(e)}` })
    }
  }

  return { step, read, edit, save, cancel: () => setStep({ step: 'pick', message: 'Nothing was saved.' }) }
}
