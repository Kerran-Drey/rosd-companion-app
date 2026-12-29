# Rangers of Shadow Deep Companion App

An unofficial, free, offline companion app for *Rangers of Shadow Deep*: ranger
sheets, levelling, companions and campaign tracking at the table.

**The app ships no book content.** You need pdf copies of the Rangers of Shadow
Deep Deluxe Edition, as well as A Gathering of Heroes if you want to play with
the extended rules. No names, rules text, stat lines or tables from the books
are shared in this repository or in the build. You add content to the app by
adding your pdf's on the "Content" tab (see more information below).


## App Guide

### Getting Started
In **Content**, choose a PDF under *Import a rulebook*: the Deluxe Edition
first, then A Gathering of Heroes. The PDF is read on the device (with pdf.js,
which also works offline), never uploaded and not kept. A review screen shows
what was found, asks for anything the book does not print, and lists the
numbers that change. Nothing is saved before that; until then the import stays
open while you look at other tabs. You can also set the appearance of the app
(light and dark theme, colours) on the content tab.

The footer shows the app's version and checks for a newer one. If something is
missing after an import, **Content > Copy app details** gives the version and
the number of entries per import, without any book content.

### Rangers & Companions

The **Rangers** tab keeps any number of rangers on the device:

- **Build**: the creation steps (background and class, stats, skills, heroic
  abilities and spells, traits, limitations, recruitment, gear) with the build
  point tracker pinned to the bottom of the screen.
- **Sheet**: the ranger at the table, with final stats and damage modifiers,
  a health tracker, conditions and hunger, skills, abilities, traits, item
  slots with uses left, permanent injuries, recruitment points and notes.
- **Levels**: the ranger's XP and the level-up log, one choice per level with
  its bonus and alternatives. XP is the starting level's, plus everything in
  the campaign log, plus the ranger's own (`rangerXp` in `src/storage/rangers.ts`).
  Each level collapses to a line with its choice, remembered on the device.
- **Companions**: any number of companions, their stat lines with injuries,
  conditions and progression, and the RP budget and companion limit.

The sheet also lets players edit gear at the table, tick off heroic abilities
and spells as they use them, and add portraits for rangers and companions
(shrunk and kept on the device). Class-only traits (free traits that come
with a class) are never offered to other rangers; a pack can also mark a
trait with `classOnly`.

Each ranger can have its own colour scheme (Build, step 1). Poisoned and
diseased are separate conditions: poison shows a reminder that the figure gets
one action per activation, and disease applies the stat effect from the rules
tables (`conditions.diseased`, or the older combined `poisonedOrDiseased`).

Companions track progression points. When the rules tables have a
`companionProgression` list (rows of `points`, `reward` and `amount`, where the
reward is a stat, `fightOrShoot`, `skill` with an optional `max`, or
`heroicAbility`), or when an imported GM tab has a companion progression
box (read by `src/engine/progression-import.ts`), fixed rewards apply on
their own and the player picks the
rest. Without the table, stat changes can be entered by hand. A companion's
gear starts from its listing and can be changed like a ranger's. The Rangers
tab lists every companion across all rangers. Each companion card has traits
(read from the listing; a trait with the hardship hook changes hunger), heroic
abilities and spells with tick boxes (from the listing, progression, or added
by the player), and gear with use counters for limited items.

### Rules Compendium
The **Rules** tab shows the rules sections and reference tables of an imported
rulebook PDF, and quick rules reminders. The app ships none. Reminders come
from optional `Quick Rule Section`, `Quick Rule` and `Quick Rule Text` columns
in the Database tab, or the player types them in and can export them as a pack.
Players can also export the sheet's GM tab as CSV (File › Download ›
Comma-separated values) and import it in the Content tab: the boxes under the
`Quick References` heading become one quick rule each, tables kept as tables
(`src/content/gm-import.ts`).

### Adding your Homebrew

The **Content** tab also has a **Homebrew** editor. It has forms for items,
abilities and spells, traits, limitations, injuries, companions, enemies and
whole classes, with the same fields as pack entries. Entries go into a
separate `personal:homebrew` pack on the device, which loads alongside the
book pack and can be exported as `my-homebrew.pack.json` to share with a
group. For rule effects, "Works like" copies the hooks of an existing entry
from the player's library, so the code needs no book names. The editor also
lists every imported entry. Changing one saves a copy with the same id in
`personal:homebrew`, which stands in for the imported one: the import stays as
it was, the change can be undone, and importing the file again keeps it.

### Scenarios & Campaign Log

The **Scenario** tab holds the scenario being played: the enemies on the
table with their stat lines and defeat counters, other XP, and notes. One
button adds the total to the next empty row of the campaign log, and another
clears the scenario. The **Campaign** log keeps notes for each scenario and is
saved on the device. Every ranger gains the XP in the log, and changing or
removing a row changes their XP with it.

## Printing your materials

**Print to PDF** on the ranger sheet and on each companion prints the sheet in
its wide layout, with boxes to tick, followed by cut-out cards (63 × 88 mm,
nine to a page on A4 and US Letter) for abilities, spells and gear, coloured by kind. **Print
cards to PDF** in the Scenario tab does the same for the scenario's enemies.
A text is never split over cards: it is set smaller, or on a card with a
second half that folds behind the first. **Print all Sheets**, at the bottom of
the Rangers tab, puts the pages of every ranger and companion in one file.
The buttons open the device's print dialog, where the player picks "Save as
PDF" or a printer (`src/print`, `src/ui/print`).

A ranger can be exported as a `.ranger.json` file. It holds only content ids
and the player's choices, never book text.

Rangers are put in order by dragging the handle on their card, or with the up
and down arrow keys while the handle has focus. The order is kept on the device
(`rangerOrder`), also in a linked party, so every player arranges their own list.

## Linked parties

One player starts a party on the **Party** tab and sends the invite link to the
others. Nobody needs an account. Every player imports their own rulebook PDFs.

- **Shared and synced:** ranger sheets, the current scenario, the campaign,
  homebrew, changes to imported entries, rule notes and enemy portraits. Every
  member can edit all of it, offline too. Only the fields a player changed are
  written, so edits to other sheets or fields are kept. If two players change the
  same field, one of the two values stays.
- **Not shared:** imported books, sheets and pack files. The party holds only
  their ids, names, and the fields a player changed, which each device applies to
  its own import. A changed text goes as a patch without the original words
  (`src/party/patch.ts`). If a player's copy has another wording, they keep
  theirs and the Party tab says so. Corrections made in the review screen of a
  PDF import belong to that import and stay on the device.
- **Missing books:** the app names the books and entries that the party uses
  and a player has not imported.
- **Encryption:** the invite link ends in `#party=<secret>`. Browsers never send
  that part. The room address and the AES-GCM key are both derived from it, so
  the server cannot read anything. Anyone with the link can read and change
  everything; *Replace link* moves the party to a new one.
- A device can be in one party at a time. Its own rangers, campaign, homebrew and
  notes stay apart, and the player chooses what to bring. On leaving, the device
  that started the party keeps all of the party's data; a guest keeps their rangers
  and the homebrew the players made.

The code is in `src/party`: `doc.ts` (records in a Yjs document), `session.ts`
(syncing), `content.ts` (homebrew and changes on top of each player's own books), `crypto.ts` and `manager.ts`.



## Technical Information

### The sync server

`server/` is a Cloudflare Worker with one SQLite-backed Durable Object per
party, which fits the free plan. It keeps an encrypted log of changes that members
replace with a snapshot when it gets long, and deletes a party nobody opened for
a year. A member who returns after that restores it from their own copy.

To run it locally: `cd server && npm install && npm run dev`, then start the app
with `VITE_SYNC_URL=http://localhost:8787 npm run dev`. `npm run check` in
`server/` tests the running server.

To deploy it from the Cloudflare dashboard:

1. **Workers & Pages › Create application › GitHub**, and pick this repository.
2. Name it `rosd-companion-sync`, set the root directory to `server`, leave the
   build command empty and the deploy command at `npx wrangler deploy`.
3. **Save and Deploy**. Later pushes to `main` deploy on their own.
4. Put the Worker's `https://….workers.dev` address in `.env.production` as
   `VITE_SYNC_URL`. Without one the app hides the Party tab.

To host the app elsewhere, add its address to `ALLOWED_ORIGINS` in
`server/wrangler.jsonc`.

### Stack

React + TypeScript, built with Vite as an installable PWA (works offline).
Zod validates every content table and rules file, Dexie stores packs in
IndexedDB, Vitest runs the tests.

```sh
npm install
npm run dev        # local app
npm test           # unit tests
npm run build      # production build in dist/
```

### How content works

- **Content packs** (`src/content/schema.ts`) hold typed tables: items, heroic
  abilities and spells, traits, limitations, classes, injuries, companions and
  enemies. Every entry has an id built from a hash of its normalized name, so
  two devices that imported the same book agree on ids.
- **Rules tables** (`src/engine/rules.ts`) hold every number the engine needs:
  XP costs, the level bonus rotation, recruitment multipliers, stat caps,
  item slots, gear and injury effects. They come from the player's rulebook
  too. A pack can carry them, or they can be loaded as their own JSON file.
  A few small ones are in the code: herbs per pouch (`slots.ts`), the cost of a
  spellbook's open slot (`ranger.ts`), and a companion's extra slots and
  starting skill bonus (`companion.ts`).
- **Rule hooks** (`src/content/hooks.ts`) link the few entries that need code,
  such as the trait that cancels the heavy armour Move penalty. The code holds
  only the SHA-256 of each name; the hook attaches when an imported entry's
  name hashes to it.

### PDF Importing

The code is in `src/pdf`:

- `text.ts`, `stat-blocks.ts` and `flow.ts` rebuild lines, stat tables and
  reading order from positioned text. They know nothing about a book.
- `recipes.ts` says where each supported book keeps its lists. A heading is
  stored as a hash, so the code holds no book text, and a printing with
  shifted pages still works. To add a book, add a recipe.
- `reference.ts` reads the rules sections and tables for the **Rules** tab, in
  the order the recipe lists them. Scenarios are left out.
- `rules-text.ts` reads the rules tables' numbers out of sentences and tables.
- `import-book.ts` puts it together into a content pack (`kind: 'pdf'`), and
  `review.ts` applies the player's corrections.

A book always wins over the sheet, whichever was imported first: its entries
replace the sheet's, with the book's own descriptions, and so do its rules
tables. Sheet entries that differ only by a typo, a plural or a note in
brackets are treated as the book's entry, and saved rangers follow along
(`src/content/library.ts`). Homebrew and entries the books do not have stay.

Only one printing of each book has been tested. If another one gives other
counts, the review screen says so. On the command line:

```sh
npm run pack:pdf -- core.pdf heroes.pdf   # writes core.pack.json, heroes.pack.json
```

### The engine

`src/engine` is pure TypeScript with no UI code:

- `xp.ts`: one XP curve derived from the rules bands (level, overflow, next level, bonus rotation)
- `recruitment.ts`: total RP and companion limit by player count
- `slots.ts`: open item slots, with the knife, scroll, spellbook and favoured-item rules
- `ranger.ts`: the whole ranger sheet (build points, stats, skills, gear, injuries, conditions, levelling, RP, slots)
- `campaign.ts`: party XP from the scenario log, and encounter XP
- `companion.ts`: companion stat lines with injuries and conditions

### Hosting on GitHub Pages

Every push to `main` builds the app and deploys it to GitHub Pages with
`.github/workflows/pages.yml`, at `https://<owner>.github.io/<repo>/`, or at
`https://<owner>.github.io/` when the repository is named `<owner>.github.io`.
The build sets `BASE_PATH` to match, so assets, the manifest and the service
worker all live under that path. The deployed site holds only the app code
and the built-in homebrew; each user imports their own content pack.

If the first run fails at "Configure Pages", open the repository's
Settings > Pages and set Source to "GitHub Actions", then re-run the workflow.

### Moving to another address

Browsers store the app's data per address, so nothing moves along by itself.
**Content > Back up everything** writes one file, and **Restore a full backup**
reads it at the new address (`src/storage/backup.ts`). GitHub does not redirect
the old address. The new one must be in `ALLOWED_ORIGINS` before linked parties
work there.
