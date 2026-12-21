/**
 * Gate for publishing: the build must contain no book content.
 *
 * Scans every file in dist/ for the names and descriptions in a personal
 * content pack (made from your own sheet or books). Built-in homebrew is
 * allowed. Run after `npm run build`:
 *
 *   npm run check:content-free -- path/to/personal.pack.json [dir or file ...]
 *
 * With no paths it checks dist/. Pass src tests scripts to check the source too.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CLASS_LIMITATION_HEADERS, CLASS_TRAIT_HEADERS, HEADERS, SKILL_HEADERS } from '../src/content/database-import.ts'
import { buildHomebrewPack } from '../src/content/homebrew.ts'
import { SKILL_LABELS, STAT_LABELS } from '../src/engine/types.ts'
import { contentPackSchema, TABLES } from '../src/content/schema.ts'

const [packPath, ...targets] = process.argv.slice(2)
const roots = targets.length ? targets : ['dist']
if (!packPath) {
  console.error('Usage: npm run check:content-free -- personal.pack.json')
  process.exit(1)
}
const pack = contentPackSchema.parse(JSON.parse(readFileSync(packPath, 'utf8')))
const homebrew = await buildHomebrewPack()
const allowed = new Set<string>()
// Text the app may contain: the homebrew pack, the sheet's own column headers,
// and the game's stat and skill terms used as labels.
const allowedText: string[] = [...Object.values(HEADERS), ...CLASS_TRAIT_HEADERS, ...CLASS_LIMITATION_HEADERS, ...SKILL_HEADERS, ...Object.values(SKILL_LABELS), ...Object.values(STAT_LABELS)]
for (const t of TABLES) {
  for (const e of homebrew[t] as { name: string; description?: string }[]) {
    allowed.add(e.name.toLowerCase())
    allowedText.push(e.name)
    if (e.description) allowedText.push(e.description)
  }
}
for (const c of homebrew.classes) for (const f of [...c.traits, ...c.limitations]) if (f.description) allowedText.push(f.description)
allowedText.sort((a, b) => b.length - a.length)

const needles = new Set<string>()
for (const t of TABLES) {
  for (const e of pack[t]) {
    if (allowed.has(e.name.toLowerCase())) continue
    // Short one-word names ("Bow", "Scroll") are ordinary words that libraries use too.
    if (e.name.includes(' ') || e.name.length >= 8) needles.add(e.name)
    if (e.description && e.description.length >= 30) needles.add(e.description.slice(0, 60))
  }
}

for (const q of pack.quickRules) {
  if (q.title.length >= 12) needles.add(q.title)
  if (q.body.length >= 30 && !q.rows) needles.add(q.body.slice(0, 60))
  for (const cell of (q.rows ?? []).flat()) if (cell.length >= 30) needles.add(cell.slice(0, 60))
}

function files(dir: string): string[] {
  if (!statSync(dir).isDirectory()) return [dir]
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

const hits: string[] = []
for (const file of roots.flatMap(files)) {
  if (!/\.(js|ts|tsx|css|html|json|webmanifest|svg|txt|md)$/.test(file)) continue
  let text = readFileSync(file, 'utf8')
  for (const a of allowedText) text = text.split(a).join(' ')
  for (const n of needles) {
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    if (re.test(text)) hits.push(`${file}: "${n}"`)
  }
}
if (hits.length) {
  console.error(`Book content found in the build:\n${hits.join('\n')}`)
  process.exit(1)
}
console.log(`No book content in ${roots.join(', ')} (checked ${needles.size} names and passages).`)
