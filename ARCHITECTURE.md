# Architecture

One page to find your way: where a request comes in, where the data is kept, where the model is called. Every path named here exists; `node scripts/check-paths.mjs` fails if one does not.

Reader is a library with two callers of its own, a command and a web screen. It has no service, no queue and no accounts. One process, one SQLite file, one read at a time.

## Where a request comes in

| Way in | File | What it does |
|---|---|---|
| The library | `src/index.ts` | `openReader()` gives the object every other way in uses: `read`, `rows`, `export`, `conflicts`, `correct`, `series` and the rest. Reads are queued here, one at a time |
| The command | `bin/reader.mjs`, then `src/cli.ts` | Parses the command line and calls the library. Holds no logic of its own beyond printing |
| The web screen | `src/web/server.ts` | An HTTP server on 127.0.0.1 only. Serves the three files in `src/web/static/` and a small JSON API that calls the library |
| A watched folder | `src/watch.ts` | Reads files as they land in a folder, through the library |

## What one read does

`src/read.ts` runs a read from start to finish and is the only place that decides its outcome (saved, held for review, failed). In order:

1. **Text.** `src/text.ts` turns the file's bytes into text, page by page (`src/docx.ts` for Word, `src/pdfwords.ts` for where each word sits on a PDF page). `src/pages.ts` cuts the pages and works out the layout fingerprint.
2. **Reading.** One of two readers produces rows:
   - `src/mapread.ts` reads a sheet, CSV or text table by the user's column map. No model.
   - `src/extract.ts` drives the model: it sends the file and the instruction from `src/prompt.ts`, keeps the loop's caps, and reads a failing page by itself.
3. **Check.** `src/handback.ts` checks every row against the schema (`src/schema.ts`), field by field, and converts units by the table in `src/units.ts`. This is the only gate between a reader and the store, and both readers go through it.
4. **Save.** `src/store.ts` saves the document's readings in one transaction and puts the affected rows together again by the trust order in `src/trust.ts`.

## Where the data is kept

`src/store.ts` is the only file that opens the database, and the `Store` class in it is the only way to the data. Its longer parts live beside it and are reached only through that class: `src/store/save.ts` (saving a document and putting together the rows that show), `src/store/corrections.ts` (what a person changes), `src/store/forget.ts` (setting a file aside, bringing it back, erasing it). No other file runs SQL. Everything is under one data folder (`.reader` unless `READER_DATA` says otherwise):

- `reader.db`, a SQLite file. `readings` is the record: every row every file gave, never changed, marked when a later read of the same file replaces it. `rows_<schema>` is what you query: one row per key, a typed column per field with its unit, basis, printed words and place beside it. It is rebuilt from the readings, so it can always be put together again. `corrections` holds what a person changed, with who, why and when. `conflicts`, `runs`, `pages`, `parsers` and the rest are listed in the test "every stored value has a real type" in `test/quality.test.ts`.
- `files/`, the original files as they were given.
- `maps/`, column maps saved per layout.

Tables are only ever added to: the columns added since the first version are one list (`ADDED_COLUMNS` in `src/store.ts`), applied when a store is opened.

## Where the model is called

Only in `src/model/`. `src/env.ts` picks which model reads:

| File | What it is |
|---|---|
| `src/model/anthropic.ts` | The real model: the vendor's API, its files service and its code sandbox. The only file that calls the vendor. **Never run in this repository; no key is on file** |
| `src/model/standin.ts` | A pretend model that knows the made-up example files only. Used by the demo and the tests |
| `src/model/recorded.ts` | Records a real model's answers and plays them back with no call |
| `src/model/prices.ts`, `src/model/errors.ts` | The cost estimate; the vendor's errors as plain sentences |

A model is two functions (`sandbox` and `page`), defined as the type `Model` in `src/extract.ts`. Nothing the model writes is run on this machine: its parser runs in the vendor's sandbox, and only rows come back.

## Settings

`src/settings.ts` is the only file that reads the environment. `.env.example` documents every setting.

## The rules, and what keeps them

| Rule | Kept by |
|---|---|
| The vendor is called from one folder; SQL is in the store only, and the store's parts are reached only through its class; settings in one file; the core does not import a reader or the web screen | `scripts/check-boundaries.mjs` |
| Code does not read a document's words to decide what something means | `scripts/check-no-word-decisions.mjs` and `quality/word-decisions.json` |
| No failure is quiet; nothing a user stored is deleted without their asking | `scripts/check-reviewed.mjs` and `quality/reviewed.json` |
| Every setting is documented | `scripts/check-settings.mjs` |
| Every README bullet has a proof | `scripts/check-claims.mjs` and `quality/CLAIMS.md` |
| Every ticked task has a proof | `scripts/evidence.mjs` |

`npm run ci` runs them all with the type check, the linter and the tests. `sh scripts/local-check.sh` runs that from a clean clone, with the advisories and the quick start. There is no hosted CI.

## Measuring a reader

`src/score.ts` scores a read against an answer key; `src/eval.ts` runs the golden set in `eval/golden/` and writes a scorecard to `eval/scorecards/`. How it is scored: `docs/EVAL.md`.

## What is weak in this design

Said here so nobody finds it later: `src/store.ts` is still the longest file at about 730 lines; the readings hold their cells as JSON; there are no accounts, so the web screen must stay on 127.0.0.1; and the whole model path is untested against the real thing. `QUALITY-AUDIT.md` has the full list.
