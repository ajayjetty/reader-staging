# Reader

**Messy files into typed rows.**

You say what rows you want. You drop in PDFs and spreadsheets. You get typed rows back, and every value carries five things with it: its **unit**, its **basis**, the **words exactly as printed**, the **page**, and the **file** it came from.

A value the file does not state is stored as **"Not stated"**. Reader's own code never guesses a value, works one out, or carries one over from the row above (the one exception is a cell a spreadsheet itself merges down several rows, and that is flagged). A model is told the same rule and can still slip, which is why the printed words and the page sit beside every value.

Reader is an open-source tool from OpenJetty, under the MIT licence. Use it as a library, as a command, or through a small web screen that runs on your own machine.

> Status: first cut, version 0.1.0. Sheets, CSVs and text tables can be read today with no key, by a column map you write (in a file or in the web screen). PDFs need the model. The real model has been run on 24 made-up documents; three of those reads failed and one invented values. Its accuracy on real files is not measured. Read [KNOWN_ISSUES.md](KNOWN_ISSUES.md) before you depend on it.

![The web screen showing one stored price, its unit, basis, printed words, file and page, with the value boxed on a picture of the page](docs/images/where-a-value-came-from.jpg)

_Click any value to see where it came from. Made-up data, from the demo, read by the stand-in model._

**Contents:** [Quickstart](#try-it-in-one-command) · [Your own files](#read-your-own-files) · [No model](#read-with-no-model-at-all-a-column-map) · [Ways to use it](#three-ways-to-use-it) · [Configuration](#configuration) · [How it works](#how-it-works) · [Use cases](#use-cases) · [Limits](#honest-limits) · [Your data](#your-data-and-your-key) · [Roadmap](#roadmap) · [Contributing](#develop)

## Who it is for

**For builders.** A short list of direct dependencies (about 210 packages once installed), TypeScript run as it is, no build step, no hosted service. The model is behind two functions in one file ([`src/model/anthropic.ts`](src/model/anthropic.ts)); the stand-in ([`src/model/standin.ts`](src/model/standin.ts)) shows what a replacement must do. The tests run with no key.

**For startups.** A file-import step you do not have to design: your users' files become your rows, and when a customer asks "where did this number come from" you have the printed words, the page and the file. You bring your own model key and pay the model vendor directly.

**For enterprises.** It runs on your own machine or server and keeps its data on local disk. Read the limits first: there are no user accounts, no access control and no audit of who read what; the files you read are sent to the model vendor; it has been run on one laptop and, until 2026-11-30, on a hosted Linux machine, on made-up files, not at volume. It is a building block to put behind your own controls, not a finished system.

## Try it in one command

You need Node 22.13 or newer and git. No key is needed for the demo.

```bash
git clone <this repository> reader
```

```bash
cd reader
```

```bash
sh setup.sh
```

That installs, makes a `.env` file for your key (left empty), and reads four example files with the stand-in model. Every company, item and figure in the example files is made up.

Checked from a clean clone on macOS with Node 22.20 on 2026-11-23, and on Linux (`node:22`) by the hosted checks used until 2026-11-30.

## What you will see

The four example files are different layouts of the same kind of thing, a supplier's prices:

| File | Layout |
|---|---|
| `1-price-list-brindlewick.pdf` | A two-page PDF table. One price says "Call for quote". One weight is in pounds. |
| `2-stock-export-quorrin.xlsx` | A messy sheet: title rows, headings on row 4, section rows, blank rows, counts, "TBD" where a price goes. |
| `3-price-survey.pdf` | A survey that gathers two suppliers' quotes for the same items. They disagree. Page 2 is a quote written as a sentence. |
| `4-price-list-brindlewick-november.pdf` | The first supplier's next list, on the same template. |

Five more files in the same folder are the hard cases, each with a test: a scan with no text layer (refused, with a sentence about OCR), a half-scanned PDF (the text pages are read, the scanned page is flagged), a sheet with merged headings two rows deep, a CSV of the same day that disagrees with the sheet, and an old `.xls` (refused, known by its first bytes).

The four demo files are read against one schema, `price_list`, and land in one table:

```text
sku      description                     category  pack_size  unit_price           weight       lead_time   in_stock
BW-1001  Hex bolt M6 x 30, zinc          fastener  100        0.19 usd_per_each    0.9 kg       3 days      true
BW-1003  Hex bolt M10 x 50, stainless    fastener  50         0.42 usd_per_each    0.997903 kg  5 days      true
BW-2003  Compression coupling 22 mm      fitting   10         [Call for quote]     1 kg         not stated  false
BW-9001  Assorted shim pack              [Shims]   25         4.1 usd_per_each     0.3 kg       3 days      true
QH-0104  Anchor bolt M12 x 110           fastener  25         [TBD]                4.445205 kg  7 days      false
```

What happened on the way:

- **"Call for quote" and "TBD" are not prices.** The value is stored as none and the printed words are kept beside it. Nothing was invented.
- **The lead time that was not printed is "not stated".**
- **"2.2 lb" became 0.997903 kg**, because the schema says weight is in kilograms. The conversion is done by a table in code, never by the model. The printed "2.2 lb" is still there beside the value.
- **"Shims" is not one of the schema's categories.** The stand-in hands it over as a value on purpose, the way a model can slip. The check in code caught it, stored none, kept the word, and flagged it.
- **The survey prints item BW-1003 twice with two prices** (0.42 from one supplier, 0.39 from the other). Both are kept. The disagreement is on record with both values, both sources and the page. It is flagged for you to settle; Reader does not pick silently.
- **BW-1001 has three prices in three files.** The newest file's price shows. The other two are on record as disagreements, with why the one that shows was chosen.
- **BW-1005 is priced by two files of the same day.** The schema says a supplier's own sheet is trusted over a survey, so the sheet shows.
- **Page 2 of the survey did not fit the parser.** That one page was read by itself, and its row is marked as such.
- **The fourth file has the same layout as the first**, so the parser kept for that layout was used again.

Ask for the record of disagreements:

```bash
READER_DATA=.reader-demo npm run reader -- conflicts --schema price_list
```

(One line of the output, wrapped here.)

```text
in one file: bw-1003 unit_price: 0.42 usd_per_each "$0.42" (3-price-survey.pdf, Brindlewick Supply, p.1, shown)
  against 0.39 usd_per_each "$0.39" (3-price-survey.pdf, Pellham-Voss Fittings, p.1);
  the file prints this row twice with different values; the first printed shows; check which is right
```

Note that `npm run reader` uses the folder `.reader` and the demo uses `.reader-demo`. To look at the demo's data with the other commands, put `READER_DATA=.reader-demo` in front.

## Read your own files

1. Put your Anthropic API key in `.env` (the one place for it), after the equals sign on this line:

   ```text
   ANTHROPIC_API_KEY=
   ```

2. Write a schema, or start from one in [`schemas/`](schemas/):

   ```json
   {
     "name": "price_list",
     "row": "one priced item as one source prices it",
     "key": ["sku"],
     "sources": ["supplier_sheet", "supplier_price_list", "survey"],
     "fields": [
       { "name": "sku", "type": "text", "description": "The item's own code, exactly as printed." },
       { "name": "unit_price", "type": "number", "units": ["usd_per_each", "usd_per_kg"] },
       { "name": "weight", "type": "number", "unit": "kg" },
       { "name": "lead_time", "type": "number", "unit": "days" },
       { "name": "in_stock", "type": "boolean" }
     ]
   }
   ```

   - `row` says what one row is. `key` says which fields make two rows the same row.
   - Field types: `text`, `number`, `integer`, `boolean`, `date`, `email`, `enum` (with `values`).
   - `unit` is the unit a number is stored in. A value printed in another unit of the same measure is converted (the table is in [`src/units.ts`](src/units.ts)). `units` lists units a number may be stored in as stated.
   - `sources` is optional: the kinds of file you have, most trusted first.

3. Check the setup, and look at what would be sent, before spending anything:

   ```bash
   npm run reader -- doctor
   ```

   ```bash
   npm run reader -- read prices.pdf --schema ./my-schema.json --dry-run
   ```

   To cap what one read may cost, set `READER_MAX_USD_PER_READ` in `.env`. Every read prints the tokens the model said it used and an estimated cost; the vendor's bill is the truth.

4. Read:

   ```bash
   npm run reader -- read prices.pdf stock.xlsx --schema ./my-schema.json --source supplier_sheet
   ```

   ```bash
   npm run reader -- export --schema ./my-schema.json --format csv --out rows.csv
   ```

It reads PDF (with a text layer), `.xlsx`, `.xlsm`, `.docx`, `.csv`, `.tsv`, `.txt`, `.md` and `.json`.

## Read with no model at all: a column map

For a sheet, a CSV or a text table, you can skip the model. You say which heading is which field, and code reads the file the same way every time. No key, no cost, nothing sent anywhere.

```json
{
  "schema": "price_list",
  "sheet": "Stock",
  "columns": {
    "sku": "Item No.",
    "description": "Item",
    "unit_price": { "heading": "Net $", "unit": "usd_per_each", "basis": "net" },
    "weight": { "heading": "Wt (lbs)", "unit": "lbs" },
    "lead_time": { "heading": "Ships in", "unitWords": { "days": "days", "week": "weeks", "weeks": "weeks" } },
    "in_stock": { "heading": "Avail?", "yes": ["Y"], "no": ["N"] }
  },
  "sections": { "field": "category", "values": { "FASTENERS": "fastener", "FITTINGS": "fitting", "TOOLS": "tool" } }
}
```

```bash
npm run reader -- read examples/files/2-stock-export-quorrin.xlsx --schema price_list --map examples/maps/2-stock-export-quorrin.map.json
```

The map is your word and code guesses nothing: a heading is matched as you spell it, a cell that is not of its field's type is stored as none with its words kept, and every line passed over (a section name, a subtotal) is named in a flag. Everything after the reading is the same as with a model: the check against the schema, units, the trust order, the record of disagreements. A column map cannot read a PDF.

A yes-or-no column is read by the words you list (`"stocked": { "heading": "In stock", "yes": ["Y"], "no": ["N"] }`); the map must list them, because code holds no words of its own for yes and no. A word on neither list is stored as none with its words kept.

If a sheet has notes or totals under its table, add `"keyPattern": "^[A-Z]{2}-[0-9]+$"` (your own pattern for what an item code looks like); lines whose key does not fit are passed over and named. If the file prints its own count or totals, name those lines (`"stated": { "rows": "Total items", "sums": { "line_total": "Total due" } }`) and Reader checks them against what it read and says when they do not agree. A total is never used to fill a row. A workbook's own oddities are read and said in flags: a value merged down several rows reaches each of them, hidden rows and sheets are read, a formula gives the result the sheet stored.

Scored on the 24 golden documents that are sheets, CSVs or text tables: 969 values right, 9 kept as printed words, none wrong, none missed, none invented ([scorecard](eval/scorecards/column-map.md)). Those maps were written by the document generator, so that is the best case.

## A folder that reads itself

Point Reader at a folder and it reads what lands there:

```bash
npm run reader -- watch ./inbox --schema price_list
```

Each file that is read moves to `inbox/done/`; one that cannot be read moves to `inbox/failed/` with a note beside it saying why, in one sentence. A file whose layout already has a saved column map is read by that map, with no model and no key; `--map` gives one map for the whole folder. `--once` reads what is waiting and stops.

## Three ways to use it

**As a command.** `npm run reader -- help` lists every command. The ones used most: `read`, `rows`, `export`, `conflicts`, `history`, `correct`, `series`, `watch`, `runs`, `serve`, `demo`.

**As a web screen.** `npm run serve`, then open `http://127.0.0.1:4380`. Pick a schema, drop files, click a value to see where it came from: for a PDF, a picture of the page with the value boxed; for a sheet, its cell; and every other reading of that row. It answers on your own machine only.

**As a library.**

Reader is not on npm yet. From a checkout, import `src/index.ts` and run your script with `tsx` (the code is TypeScript, run as it is).

```ts
import { openReader, loadSchema } from "./src/index.ts";

const reader = await openReader();                 // data in ./.reader, model from .env
const schema = loadSchema("price_list");           // or parseSchema({...}) for your own
const result = await reader.read({ file: "prices.pdf", schema, sourceKind: "supplier_price_list" });

result.status;      // "saved", "review" or "failed"
result.message;     // one or two plain sentences
result.rows;        // this file's rows: every field is { value, unit, basis, raw, page }
result.flags;       // everything the check noticed
result.conflicts;   // where this file disagrees with itself or with another file

reader.rows(schema);             // the table: one row per key
reader.export(schema, "json");   // or "csv"
reader.close();
```

`read` does not throw for a file it cannot read. The result says why, in one sentence.

## When Reader is wrong, or you know better

You can correct a value. Your correction shows over every file from then on, and it is kept with who made it, when and why. No file's reading is changed: each is still there, and each one that disagrees with you is listed as disagreeing.

```bash
npm run reader -- correct --schema price_list --key BW-1001 --field unit_price --value 0.21 --who Sam --why "confirmed by phone"
```

```bash
npm run reader -- confirm --schema price_list --key BW-1002 --field unit_price --who Sam
```

When two files disagree and one of them is right, you do not have to type the value: choose the file.

```bash
npm run reader -- settle --schema price_list --key BW-1001 --field unit_price --file 1-price-list-brindlewick.pdf --who Sam
```

That disagreement is then marked as settled by you. If a file read later states yet another value, that is a new disagreement, and it stays open.

A correction is checked like any other value (a price must be a number, in a unit the field takes) and refused with the reason when it does not fit. `reader corrections` lists them all (`--format csv` gives a report to sign off); `reader undo <number>` takes one back. In the table and the exports, each field says whether a person corrected or confirmed it (`<field>__by`). A confirmation holds for as long as the same value shows; if a newer file shows another, the mark comes off and that is recorded.

## The same report every month

Read the same kind of report again and again, and Reader keeps every reading. Three commands turn that into something you can analyse:

```bash
npm run reader -- series --schema price_list --out series.csv
```

One row per item per date, as the files stated it: typed, one unit per field. `--shape long` gives one line per field.

```bash
npm run reader -- gaps --schema price_list
```

Where the series has holes: an item listed in January and March and not in February. Holes are reported. They are never filled.

```bash
npm run reader -- diff --schema price_list
```

What changed between the last two dates (or any two): what appeared, what is no longer listed, which values moved and by how much.

A worked example reads a made-up year of one supplier's monthly lists, layout change and missing month included: `npm run example:year` ([what it shows](docs/examples/a-year-of-reports/)). What the data set is, and what it cannot support, is in [docs/ANALYSIS.md](docs/ANALYSIS.md).

## Where the rows go

- **A database table.** A local SQLite file at `.reader/reader.db`. Each schema gets a table `rows_<name>`: one row per key, a typed column per field, and beside each field `__unit`, `__basis`, `__raw`, `__page`, `__cell` (for a value from a sheet or a CSV) `__file`, and `__by` (set when a person corrected or confirmed it). Any SQLite tool can query it.
- **CSV** and **JSON**, from `export`.

Also kept: every reading every file gave (`readings`), every disagreement (`conflicts`), every read with its flags and timings (`runs`), the text of every page (`pages`), the parser for each layout (`parsers`), and the original files (`.reader/files`). Nothing leaves your disk except what is sent to the model when a key is set.

## Configuration

Every setting is an environment variable, or a line in `.env`. All are optional; with no key, Reader uses the stand-in model. `.env.example` lists them, and a check keeps that list equal to what the code reads.

| Setting | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Your key. With one set, the real model reads |
| `ANTHROPIC_AUTH_TOKEN` | none | A bearer token, in place of a key |
| `READER_MODE` | by whether a key is set | `standin`, `anthropic`, `record` (real model, answers saved) or `replay` (saved answers, no key) |
| `READER_MODEL` | `claude-opus-5-5` | The vendor's model id |
| `READER_EFFORT` | `high` | `low`, `medium`, `high`, `xhigh` or `max` |
| `READER_DATA` | `.reader` | Where the database and the original files are kept |
| `READER_RECORDINGS` | `eval/recordings` | Where recorded answers are kept |
| `READER_MAX_USD_PER_READ` | no cap | Stops a read when its estimated cost reaches this |
| `READER_MAX_RETRIES` | `2` | Tries again on a timeout, a rate limit or an overload |
| `READER_STUCK_MS` | `600000` | How long the model's stream may say nothing |
| `READER_FIX_MINUTES_MOST` | `12` | Minutes the model may spend fixing its parser |

## How it works

```mermaid
flowchart LR
  F[PDF, sheet, CSV, Word, text] --> T[Text and pages]
  T --> M{Column map?}
  M -- yes --> C[Check against your schema]
  M -- no --> P[Model writes or reuses a parser in its sandbox]
  P --> C
  C --> S[(Readings in SQLite)]
  S --> R[Rows by trust order]
  R --> O[Table, CSV, JSON, web screen]
```

1. **Text.** The file's text is taken page by page. No word is cut.
2. **Layout fingerprint.** A hash of the template's own words (the lines and labels that hold no figure) and of the table's shape, not of the data. Two reports from one template are meant to share it. The rule is simple and it misses. Measured on made-up layouts: 30 of 30 twin pairs in a first set; in a harder set, 4 of 10 by the fingerprint alone and 8 of 10 with the heading row as a second key ([scorecard](eval/scorecards/fingerprint.md)). Both sets were used to shape the rule, so neither is a fair test of it any more.
3. **Parser.** The model is given the file in its code sandbox and is asked to write a small parser for that layout, run it, check its own output (lines it missed, pages with no rows, the count the document states), and fix it. The loop is capped in code at 3 fix rounds or 12 minutes, whichever comes first. This step has been run against the real model on 24 made-up documents.
4. **Check.** Every line that comes back is checked in code against your schema. A value of the wrong type is stored as none with its printed words, and flagged. Nothing refuses the whole file.
5. **Page fallback.** A page the parser left failing is read by itself. If too many pages fail (more than 10, or more than a fifth of a document longer than 5 pages), nothing is saved and the read is held for you to look at.
6. **Save.** One transaction per document. If any part fails, nothing of that document is stored.
7. **Cache.** The parser is kept under the layout fingerprint and the schema. The next file of that layout starts from the kept parser.

When two files read the same row, the row that shows is put together field by field: the newer file wins; on the same day the more trusted kind of source wins; a field the winner does not state is taken from the next file that states it. Each field says which file it came from. Every disagreement is recorded.

The map of the code is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Use cases

What it is built for. Only the first and the last have been run end to end, on made-up files with no model; the others are what the design is for and have not been shown.

- Supplier price lists and stock exports, in whatever layout each supplier sends, into one table.
- Invoices and statements into lines you can total and check (`schemas/invoice_lines.json`).
- Inspection reports, test sheets and equipment schedules into readings (`schemas/equipment_readings.json`).
- Market reports and surveys that gather several sources, where you need to see who said what.
- Any monthly report that arrives in the same layout with new numbers.

Each of these is worked through, with what is proven today and what is not, in [docs/USE-CASES.md](docs/USE-CASES.md). One of them runs end to end with no key: [twelve suppliers, twelve spreadsheets, one table](docs/examples/twelve-suppliers/) (`npm run example:suppliers`). Where spreadsheets stand in full: [docs/SPREADSHEETS.md](docs/SPREADSHEETS.md).

## Scores

Every scorecard in the repository, the good and the bad, on made-up documents. The real model has read about half the set, once; the figures as first measured are poor, and most of that traces to two faults since fixed ([the trace](docs/GOLDEN-RUN-2026-11-30.md)).

<!-- scores:start (made by scripts/readme-scores.mjs; do not edit by hand) -->

| Scorecard | What read | Documents | Right | Kept as printed | Wrong | Missed | Invented | Failed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [column-map](eval/scorecards/column-map.md) | Sheets, CSVs and text tables, by a column map. **No model.** Maps made by the generator: the best case | 24 | 969 | 9 | 0 | 0 | 0 | 0 |
| [real-claude-opus-5-5-2026-12-04T1919](eval/scorecards/real-claude-opus-5-5-2026-12-04T1919.md) | **The real model, the paid retest of 2026-12-04**, in which no document failed. Its 13 faults are in three documents. [The trace](docs/GOLDEN-RUNS-2026-12.md) | 51 | 2120 | 22 | 7 | 6 | 0 | 0 |
| [real-claude-opus-5-5](eval/scorecards/real-claude-opus-5-5.md) | **The real model, the paid run of 2026-12-04**, as measured: 19 documents failed or were held, most when the model went silent, and were not read again. [The trace](docs/GOLDEN-RUNS-2026-12.md) | 51 | 1213 | 14 | 6 | 778 | 0 | 15 |
| [replay-already-seen](eval/scorecards/replay-already-seen.md) | **Already seen, not a score:** the same answers replayed after fixes made from looking at them | 23 | 1075 | 6 | 11 | 0 | 6 | 0 |
| [stand-in](eval/scorecards/stand-in.md) | **Not a score of anything:** the stand-in is code that knows these files. It shows the eval runs | 9 | 340 | 4 | 0 | 0 | 0 | 0 |

<!-- scores:end -->

## Honest limits

- **Slow and costly the first time it sees a layout.** The model writes and tests a program for that layout, using a capable model with a code sandbox. The two first reads we have of a layout took 68 and 69 seconds and cost about $0.31 and $0.25, on short made-up files ([what happened](docs/FIRST-REAL-READ.md)). A long or hard file has not been measured.
- **A kept parser is not free.** The next file of the same layout skips the writing, but the kept parser is still run in the model's sandbox, so it is still one model call.
- **One model vendor.** Anthropic's API, with its Files API and code execution tool. No other vendor is supported.
- **No OCR of its own.** A scanned PDF with no text layer is refused with a sentence saying so. Run it through an OCR tool first.
- **The real-model path is lightly tested.** Three first reads went well ([the write-up](docs/FIRST-REAL-READ.md)). The first wider run did not: of 26 made-up documents, 3 failed and 6 values were truly invented, in a survey ([the trace](docs/GOLDEN-RUN-2026-11-30.md)). No scan, trap, long document or real-world file has been scored. The stand-in model only reads the example files.
- **Not for decisions nobody checks.** A model can misread a page. The raw words, the page and the flags are there so that a person can check. Use them.
- No old `.xls` or `.doc`, no images, no slides. Word files (`.docx`) are read, but that reader has only been tried on a file we built by hand.
- One reader at a time, one machine, local disk.

More in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Your data and your key

- Your key lives in `.env`, which git ignores. It is read once and sent only to the model vendor's API.
- With a key set, each file you read, and its text, is uploaded to the model vendor so its sandbox can open it. Reader asks the vendor to delete those copies when the read ends, and says so on the read if a delete fails. What the vendor keeps and for how long is the vendor's policy, not something Reader can promise.
- With no key, nothing leaves your machine.
- With `READER_OFFLINE=1`, Reader connects to nothing but your machine, whatever key is set.

See [SECURITY.md](SECURITY.md).

## Roadmap

Reader moves one version at a time, and a version passes only through a written gate ([VERSIONS.md](VERSIONS.md)). The months and all 200 tasks are in [ROADMAP.md](ROADMAP.md) and [TASKS.md](TASKS.md); these are targets, not promises.

| Version | Target | What it solves | Status |
|---|---|---|---|
| V1 | December 2026 | A first real read, honest and safe | In progress; its gate has not passed |
| V2 | January to March 2027 | Measured accuracy on spreadsheets and PDFs | Not started |
| V3 | April to August 2027 | A person in the loop, repeated reports, any model, volume, controls | Not started |
| V4 | September to November 2027 | Where files live, schemas, 1.0 | Not started |

## Develop

```bash
npm test
```

```bash
npm run check
```

```bash
npm run scan
```

```bash
npm run eval
```

The last one reads the golden set and writes a scorecard: right, kept raw, wrong, missed, invented. How it is scored is in [docs/EVAL.md](docs/EVAL.md). Where things stand today is in [STATUS.md](STATUS.md).

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [CHANGELOG.md](CHANGELOG.md) and [MANUAL_TEST.md](MANUAL_TEST.md).

## Licence

MIT. See [LICENSE](LICENSE). What Reader installs, and each licence: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
