/**
 * Build a personal content pack from a Database tab CSV and, optionally, a
 * rules tables JSON file. The output stays on your machine; never commit it.
 *
 *   npm run pack:build -- database.csv [rules.json] [out.pack.json]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { importDatabaseCsv } from '../src/content/database-import.ts'
import { parseRules } from '../src/engine/rules.ts'

const [csvPath, rulesPath, outPath = 'personal.pack.json'] = process.argv.slice(2)
if (!csvPath) {
  console.error('Usage: npm run pack:build -- database.csv [rules.json] [out.pack.json]')
  process.exit(1)
}
const { pack, report } = await importDatabaseCsv(readFileSync(csvPath, 'utf8'))
if (rulesPath) pack.rules = parseRules(JSON.parse(readFileSync(rulesPath, 'utf8')))
writeFileSync(outPath, JSON.stringify(pack, null, 2))
console.log(`Wrote ${outPath}`)
console.table(report.counts)
for (const issue of report.issues) console.log(`- [${issue.table}${issue.row ? ` row ${issue.row}` : ''}] ${issue.message}`)
