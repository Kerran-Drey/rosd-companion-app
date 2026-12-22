import { getDocument, GlobalWorkerOptions, PasswordException } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { readPages } from './read-pdf.ts'
import type { PageText } from './text.ts'

// The legacy build also runs on phones that have not been updated for a while.
GlobalWorkerOptions.workerSrc = workerUrl

/** Read the text of a PDF the player picked. Load this file on demand: pdf.js is large. */
export async function readPdfFile(file: Blob, onProgress?: (done: number, total: number) => void): Promise<PageText[]> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    return await readPages(await task.promise, onProgress)
  } catch (e) {
    if (e instanceof PasswordException) throw new Error('This PDF is locked with a password. Save a copy without one and import that.')
    throw e
  } finally {
    await task.destroy()
  }
}
