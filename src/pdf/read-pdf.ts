import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PageText } from './text.ts'

/** Collect the positioned text of every page. The document stays in memory only. */
export async function readPages(
  doc: Pick<PDFDocumentProxy, 'numPages' | 'getPage'>,
  onProgress?: (done: number, total: number) => void,
): Promise<PageText[]> {
  const pages: PageText[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const [x0, y0, x1, y1] = page.view
    const content = await page.getTextContent()
    pages.push({
      page: n,
      width: x1 - x0,
      height: y1 - y0,
      runs: content.items.flatMap((i) =>
        'str' in i
          ? [{ text: i.str, x: i.transform[4] - x0, y: i.transform[5] - y0, width: i.width, size: i.height, font: i.fontName }]
          : [],
      ),
    })
    page.cleanup()
    onProgress?.(n, doc.numPages)
  }
  return pages
}
