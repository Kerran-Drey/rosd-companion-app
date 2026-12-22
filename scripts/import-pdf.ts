/**
 * Read rulebook PDFs on the command line, as the Content tab does. The output
 * stays on your machine; never commit it.
 *
 *   npm run pack:pdf -- core.pdf [supplement.pdf ...]
 *
 * Writes <name>.pack.json next to each PDF. Give the main rulebook first.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildLibrary } from '../src/content/library.ts'
import type { ContentPack } from '../src/content/schema.ts'
import { TABLES } from '../src/content/schema.ts'
import { importBook } from '../src/pdf/import-book.ts'
import { readPages } from '../src/pdf/read-pdf.ts'

const paths = process.argv.slice(2)
if (!paths.length) {
  console.error('Usage: npm run pack:pdf -- core.pdf [supplement.pdf ...]')
  process.exit(1)
}
const packs: ContentPack[] = []
for (const path of paths) {
  const task = getDocument({ data: new Uint8Array(readFileSync(path)) })
  const { pack, issues } = await importBook(await readPages(await task.promise), { library: buildLibrary(packs) })
  await task.destroy()
  packs.push(pack)
  const out = path.replace(/\.pdf$/i, '') + '.pack.json'
  writeFileSync(out, JSON.stringify(pack, null, 2))
  console.log(`Wrote ${out}: ${TABLES.filter((t) => pack[t].length).map((t) => `${pack[t].length} ${t}`).join(', ')}`)
  for (const issue of issues) console.log(`- [${issue.table}] ${issue.message}`)
}
