import type { Library } from '../../content/library.ts'
import { computeCompanion, type CompanionSheet } from '../../engine/companion.ts'
import { computeRanger, type RangerSheet } from '../../engine/ranger.ts'
import type { RulesTables } from '../../engine/rules.ts'
import { companionCards, rangerCards } from '../../print/cards.ts'
import { rangerXp, type CompanionRecord, type RangerRecord } from '../../storage/rangers.ts'
import { generalTraitRules, hasTraitRules, printItemTags } from '../rangers/shared.ts'
import { themeStyle } from '../themes.ts'
import { CardPages } from './CardPages.tsx'
import { PrintCompanionSheet, PrintRangerSheet } from './PrintSheets.tsx'

/** A ranger's sheet, then their cards, in their own colours. */
export function RangerPages({ record, sheet, lib }: { record: RangerRecord; sheet: RangerSheet; lib: Library }) {
  return (
    <div className="print-set" style={themeStyle(record.theme)}>
      <PrintRangerSheet {...{ record, sheet, lib }} showTraits={hasTraitRules(sheet, lib)} />
      <CardPages cards={rangerCards(sheet, record.build, printItemTags)} />
    </div>
  )
}

/** A companion's sheet, then their cards. Without a colour scheme of their own they have their ranger's. */
export function CompanionPages({
  companion,
  sheet,
  record,
  lib,
}: {
  companion: CompanionRecord
  sheet: CompanionSheet
  /** The ranger they follow. */
  record: RangerRecord
  lib: Library
}) {
  return (
    <div className="print-set" style={themeStyle(companion.theme ?? record.theme)}>
      <PrintCompanionSheet {...{ companion, sheet, lib }} ranger={record.build.name} showTraits={generalTraitRules(lib).traits} />
      <CardPages cards={companionCards(sheet, companion, lib, printItemTags)} />
    </div>
  )
}

/** Everyone's pages in one go: each ranger, followed by their companions. */
export function AllPages({ rangers, lib, rules, logXp }: { rangers: RangerRecord[]; lib: Library; rules: RulesTables; logXp: number }) {
  return rangers.flatMap((r) => [
    <RangerPages key={r.id} record={r} sheet={computeRanger(r.build, { players: r.players, campaignXp: rangerXp(r, logXp) }, lib, rules)} lib={lib} />,
    ...r.companions.map((c, n) => <CompanionPages key={`${r.id}-${n}`} companion={c} sheet={computeCompanion(c, lib, rules)} record={r} lib={lib} />),
  ])
}
