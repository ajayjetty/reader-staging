# Tasks: 200 steps to 1.0

Grouped by the months of `ROADMAP.md`. Every task has a proof; a task is ticked only when its proof exists in this repository. "Needs a key" marks a task that cannot be proven until a model key is on file for this project. The owner changes this list as he goes; when he does, both files are updated and the numbering is kept stable (a dropped task is struck through, never renumbered).

**Work goes version by version (`VERSIONS.md`).** Only the current version's tasks are worked on, and only its ticks count. A tick marked "Early: re-verify at V2" (or V3) was built before its version came: the code stays, the tick does not count, and the task is proved again when that version starts. `node scripts/versions.mjs` prints the count by version and fails if a mark is missing. `STATUS.md` shows it at the top.

## December 2026: the first real read

- [x] **001.** Print the exact instruction and file list a read would send, with no call made (`reader read --dry-run`). Proof: a test that the dry run makes no model call and prints the schema's fields.
- [x] **002.** Record on every run what the model reported using: input, output and cached tokens, and the model's name. Proof: columns on `runs`, filled by the stand-in with zeros and tested.
- [x] **003.** A price table in one file (`src/model/prices.ts`), dated and sourced, that turns tokens into an estimated cost per run; say "estimate" wherever it is shown. Proof: unit test; the source link in the file.
- [x] **004.** `reader runs --detail <id>`: one run's stages, times, tokens, estimated cost and every flag. Proof: test on a stand-in run.
- [x] **005.** A run log writer: `reader read --log docs/runs/` saves a dated Markdown record of a read (file, schema, status, times, flags; never file contents). Proof: test; one stand-in log committed.
- [x] **006.** A spending guard: `READER_MAX_USD_PER_READ` ends a call when the stream's running estimate passes it, makes no further call once a read has reached it, and will not start a read on a model with no price on file. (Changed while building: there is no check before the first call, because that would need a token count we would have to guess.) Proof: test with a fake model that reports its use.
- [x] **007.** A connection check: `reader doctor` says whether a key is set, whether the vendor answers and knows the model, and whether its files service answers, without reading any file or using tokens. Whether the key may run code cannot be known without a read, and it says so. Proof: test of each message with a fake vendor. (The live half needs a key.)
- [x] **008.** (Needs a key.) Read example file 1 with the real model. Proof: run log committed; `KNOWN_ISSUES.md` item 1 rewritten with exactly what happened.
- [x] **009.** (Needs a key.) Fix whatever task 8 breaks in `src/model/anthropic.ts` (output folder, file ids, paused turns). Proof: a second run log that ends "saved".
- [x] **010.** (Needs a key.) Read example file 4 and confirm the kept parser is used. Proof: run log shows the cache hit and both times side by side.
- [ ] **011.** (Needs a key.) Read example files 2, 3, 7 and 8. Proof: run logs; each compared by hand with the stand-in's rows, differences listed in `docs/runs/`.
- [ ] **012.** (Needs a key, and the owner's own files.) Three real files of the owner's, read on his machine, results judged by him. Proof: his notes, with no content of the files, in `docs/runs/`.
- [x] **013.** Compare a live read's rows with an answer key automatically (`reader compare <run> <key.json>`): right, wrong, missed, extra. Proof: test with made-up keys for example files 1 to 4.
- [x] **014.** Answer keys for the nine example files, generated from `examples/make.ts` so they cannot drift. Proof: a test that the stand-in scores full marks against them.
- [x] **015.** Retry rules for the model edge: which errors are tried again, how many times, and what the user is told. Proof: tests with a fake client for rate limit, overload, timeout and refusal.
- [x] **016.** Write `docs/FIRST-REAL-READ.md`: what happened in month 1, with the measured times and costs, and nothing rounded in our favour. Proof: the file, every figure traceable to a run log.
- [x] **017.** Replace the README's "no figure" limits with the measured ones, or keep "not measured" where month 1 did not measure. Proof: README diff reviewed against the run logs.

## January 2027: accuracy you can measure

- [x] **018.** (Early: re-verify at V2.) Define the score: per value, one of right, wrong, missed (stated in the file, not read), invented (read, not in the file), and kept-raw. Write it down in `docs/EVAL.md`. Proof: the document and a unit test of the scorer on hand-made cases.
- [x] **019.** (Early: re-verify at V2.) A golden-set format: a folder per document with a `case.json` naming the file, the schema and the answer key. Proof: loader with tests; the nine example files listed in it (their files stay in `examples/files`, where the demo reads them).
- [x] **020.** (Early: re-verify at V2.) A generator library for made-up documents (`eval/make/`): tables, forms, letters, with knobs for noise. Proof: three generators with tests that the answer key matches what was drawn.
- [x] **021.** (Early: re-verify at V2.) Ten made-up invoice layouts with keys, for `invoice_lines`. Proof: files and keys committed; the generator's own check passes.
- [x] **022.** (Early: re-verify at V2.) Ten made-up inspection and test-sheet layouts with keys, for `equipment_readings`. Proof: as above.
- [x] **023.** (Early: re-verify at V2.) Ten more price-list and stock layouts with keys, including two that are deliberately awful. Proof: as above.
- [x] **024.** (Early: re-verify at V2.) `npm run eval`: read the golden set with the chosen model and write a scorecard (Markdown and JSON). Proof: runs with the stand-in on the layouts it knows; test of the report writer.
- [x] **025.** (Early: re-verify at V2.) A recorded-model mode: save a live model's hand-backs to disk and replay them, so the eval can re-run with no key and no cost. Proof: test that a replay gives the same rows as the recording.
- [x] **026.** (Early: re-verify at V2.) (Needs a key.) Record hand-backs for the whole golden set. Proof: recordings committed (they contain only made-up data); the first real scorecard committed.
- [x] **027.** (Early: re-verify at V2.) A regression gate: the eval on recordings runs in `npm test`; a drop in right values fails. Proof: a test that a deliberately broken check fails the gate.
- [x] **028.** (Early: re-verify at V2.) Score "invented" hardest: a dedicated list of traps (a blank cell under a filled one, a total that could be computed, a unit implied by a neighbour). Proof: twelve trap documents with keys.
- [x] **029.** (Early: re-verify at V2.) Measure the fingerprint: over the golden set, how often two files of one template match, and how often two different layouts collide. Proof: numbers in the scorecard; `KNOWN_ISSUES.md` item 12 updated with them.
- [ ] **030.** Measure the page fallback: how often it is used and whether its rows score better or worse than the parser's. Proof: a section of the scorecard. **Looked at (2026-12-04):** in the retest of 49 documents no page was ever read alone, so there is nothing to compare yet. It needs documents that make a parser fail on a page.
- [x] **031.** (Early: re-verify at V2.) A scorecard page in the web screen, read from the last eval. Proof: browser check at desktop and phone width; test of the endpoint.
- [x] **032.** (Early: re-verify at V2.) Blog draft: "How we score a document reader, and why 'invented' is the number that matters" in `docs/blog/`. Proof: the draft, every figure from a scorecard.
- [x] **033.** (Early: re-verify at V2.) `docs/EVAL.md` section for contributors: how to add a document to the golden set. Proof: a contributor's dry run by following only the document.
- [x] **034.** (Early: re-verify at V2.) Publish the month's scorecard in the README, good and bad. Proof: README section generated from the JSON, with a test that they agree.

## February 2027: spreadsheets done right

- [ ] **035.** Read old `.xls` files. Choose a reader whose licence fits MIT and say which. Proof: a made-up `.xls` in the golden set scoring like its `.xlsx` twin; licence check clean. **Tied to the decision in 036:** the same library would replace the spreadsheet dependency.
- [ ] **036.** Read old `.xls` files. Choose a reader whose licence fits MIT and say which. Proof: a made-up `.xls` in the golden set scoring like its `.xlsx` twin; licence check clean. **Needs the owner's decision (2026-11-21):** the one widely used reader on the npm registry (`xlsx` 0.18.5, Apache-2.0) has two open high-severity advisories with no fix published there (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9, as `npm audit` reports). Its fixed versions are given out from its maker's own site, not the registry. A tool that opens files from strangers should not take the registry version. The choice is the owner's: install from the maker's site, or keep refusing `.xls` with the sentence it gives today.
- [x] **037.** (Early: re-verify at V2.) Many sheets: each sheet a page, named in every value's source. Proof: a three-sheet made-up workbook; values cite the sheet name.
- [x] **038.** (Early: re-verify at V2.) Cell addresses as the source for sheet and CSV values (`D9`, shown as `Stock!D9` with the sheet's name) alongside the page. Proof: a stored column per field (`<field>__cell`), in the exports and the web panel, tested; a model is asked for it too, and what it gives is kept only when it is an address.
- [x] **039.** (Early: re-verify at V2.) Merged cells down a column carry their value to the rows they cover, and each such merge is named in a flag as the sheet's own statement (not a guess). A cell merged across columns still gives its value once. Proof: test workbook with a merged group column.
- [x] **040.** (Early: re-verify at V2.) Formulas: the result the sheet stored is read and never worked out again; the count of formula cells and the first one are named; a formula with no stored result reads as empty and is named with what to do. (Changed while building: the formula's own text is not kept beside the value. A value's shape has no place for it yet.) Proof: test workbook.
- [x] **041.** (Early: re-verify at V2.) Hidden rows, hidden columns and hidden sheets: read like any other, and each named in a flag. Proof: test workbook.
- [x] **042.** (Early: re-verify at V2.) Dates and numbers as the sheet formats them: a date cell is a date, a percent is a percent, a number kept as text is read as written and counted in a flag. Proof: test workbook with each case.
- [x] **043.** (Early: re-verify at V2.) Currency and number formats in raw: the raw keeps what the user saw ("$1,204.50"), not the stored float, for the plain formats (a currency sign, thousands separators, fixed decimals, percent). Any other format gives the plain number; none is guessed at. Proof: unit test of each format and of formats left alone.
- [x] **044.** (Early: re-verify at V2.) (Brought forward to November 2026.) The no-model path: a sheet, CSV or text table is read by code alone from the user's own column map (headings to fields, units, the words for yes and no, a date's format, section rows), never by guessed synonyms. Proof: `reader read --map map.json`; tests that make no model call; `eval/scorecards/column-map.md` over the 24 golden documents that are not PDFs.
- [x] **045.** (Early: re-verify at V2.) (Brought forward.) A column-map builder in the web screen: it shows the file's first lines, the user picks the heading line and ties each field to a heading (with its unit, unit words, the words for yes and no, a date's format), and the map that read a file is kept for its layout. Proof: browser check at desktop and phone width on a made-up CSV; endpoint tests; the map offered again for the next file of the layout.
- [ ] **046.** Very large sheets: a 200,000-row made-up CSV and workbook read in bounded memory. Proof: a test that records peak memory and time; the numbers in `docs/`. **Partly done (2026-12-04):** a column-map read of a CSV takes one row at a time: 200,000 rows in 8.6 s and 298 MB (`docs/PERFORMANCE.md`), with a test that 60,000 rows fit in an 80 MB heap. Still open: the file's text and a key per row are held, and a workbook is opened whole (200,000 rows: 10.8 s, 1,087 MB), left so on purpose (`docs/PERFORMANCE.md`).
- [x] **047.** (Early: re-verify at V2.) CSV dialects: semicolon and tab separators, quoted newlines, a byte-order mark, Latin-1. Proof: one made-up file each.
- [x] **048.** (Early: re-verify at V2.) Totals and subtotals: never rows; checked against the rows when the file prints them, and a mismatch flagged. With a column map the user names the count line and each total line (`stated`); the figures are compared with what was read, a difference is said with both figures, and no row is ever changed or filled from a total. Proof: tests with a right total, a wrong total, a missing label, and the example stock sheet's own count.
- [x] **049.** (Early: re-verify at V2.) A sturdier fingerprint for one-page files: the heading row's shape wherever it sits, not the first six lines. Proof: collision and match rates before and after, from the January measure.
- [x] **050.** (Early: re-verify at V2.) Spreadsheet section of the eval at the month's target, or a written account of why not. Proof: scorecard.
- [x] **051.** (Early: re-verify at V2.) Worked example in `docs/examples/`: "Twelve suppliers, twelve spreadsheets, one table", with made-up files. Proof: the example runs from a clean clone by its own instructions.

## March 2027: PDFs done right

- [x] **052.** (Early: re-verify at V2.) Keep word positions when reading PDF text (pdf.js gives them, as runs of words with their place). Proof: each PDF page's runs stored (`page_runs`); test on example file 1 against where its maker draws things.
- [x] **053.** (Early: re-verify at V2.) Bounding boxes for values: find the raw words on the page and give their box, settled by the row's key. Proof: every stated value in example files 1, 3 and 4 is boxed (86, 17 and 64 values); on file 1 each box is checked to sit in its own column and row; a value whose words cannot be settled to one place has no box and says so. (The box is worked out from the stored runs when asked for, not stored per value.)
- [x] **054.** (Early: re-verify at V2.) Render a page to an image for the viewer, on the user's machine. Proof: an endpoint that returns a page's picture as a PNG, made from the file as it was given and not kept; the renderer is the PDF engine already in use (Apache-2.0) with its canvas (MIT), both in the licence check.
- [x] **055.** (Early: re-verify at V2.) The web panel shows the page's picture with the value boxed on it, beside the page text; if the picture cannot be made, the page drawn from its words stands in. Proof: browser check, desktop and phone; endpoint tests.
- [ ] **056.** Text order: columns, headers and footers kept apart so a two-column page reads in order. Proof: made-up two-column file. **Partly done (2026-11-21):** a two-column page is read down the left then down the right when the PDF lists its words column by column, as layout programs do (tested). When a PDF lists them row by row the two columns come out side by side, like a table's cells; code cannot tell the two apart, and nothing is done about headers and footers yet.
- [ ] **057.** Tables that run across pages: the heading repeated or not, a row split across a page break. Proof: two made-up files.
- [x] **058.** (Early: re-verify at V2.) Rotated pages and landscape tables. Proof: a made-up page stored sideways and marked to be turned is read; its words are placed as the page is shown, every run inside the page, so a box lands on the words in the page's picture.
- [ ] **059.** An OCR plug-in point: `ocr: (pageImage) => words`, off by default, with one open-source engine wired as an optional install. Proof: example file 5 read with it on; refused as before with it off.
- [ ] **060.** OCR values marked as such on every value, and scored separately in the eval. Proof: stored flag; scorecard section.
- [ ] **061.** Ten made-up scanned documents (printed, rendered to images with noise and skew) with keys. Proof: in the golden set.
- [ ] **062.** An optional layout front end: use Docling, when installed, to hand the model tables as structure. Proof: an adapter behind a flag; eval scores with and without, published.
- [x] **063.** (Early: re-verify at V2.) Password-protected and damaged PDFs: one plain sentence each. Proof: tests.
- [x] **064.** (Early: re-verify at V2.) Forms: values typed into a PDF's form fields are read from the fields, by the field's name, added under the page's text; a field left blank says so; a typed value can be boxed where its field is. Proof: a made-up fillable PDF built in the test (text fields, a tick box, a blank field).
- [x] **065.** (Early: re-verify at V2.) Footnotes and units in headings ("all figures in thousands"): carried to the values as basis, never multiplied silently. Proof: by column map on the trap sheet, the figure stays as printed and its basis says thousands; the instruction to a model says the same rule in words (not yet tried with a model).
- [x] **066.** (Early: re-verify at V2.) Word files (`.docx`): text and tables read (a table's rows as lines of cells, so a column map reads it like a sheet); tracked changes read as accepted, and said. Proof: a made-up file built by hand in the test; the zip reader's licence is in the check (MIT). Not yet tried on a file saved by Word itself.
- [ ] **067.** PDF section of the eval at the month's target, or a written account of why not. Proof: scorecard.
- [ ] **068.** Worked example: "A 40-page report, and where every number came from". Proof: runs from a clean clone.

## April 2027: a person in the loop

- [x] **069.** (Early: re-verify at V3.) A corrections table: field, old value, new value, who, when, why; never an overwrite of a reading. A correction is checked against its field like any value and refused with the reason when it does not fit. Proof: store tests.
- [x] **070.** (Early: re-verify at V3.) A correction is a source that outranks every file. When a newer file is read the correction still shows, and each file that states something else is recorded as disagreeing with it. Proof: tests for a file read before, a newer file read after, a file that agrees, and the same file read again.
- [x] **071.** (Early: re-verify at V3.) Correct a value from the web panel (and confirm one). Proof: browser check at desktop and phone width; endpoint tests; a correction survives a re-read of the same file (store test).
- [x] **072.** (Early: re-verify at V3.) Confirm a value ("I checked this"): stored, shown (`<field>__by`), exportable. The mark holds for as long as that same value shows; when a newer file shows another, the mark comes off and the confirmed value is recorded against it. Proof: test.
- [x] **073.** (Early: re-verify at V3.) A review queue: every value kept as words with no typed value, and the flags of each file's last read, as a list to work through ("To check"); the disagreements are listed beside it. Each item opens the value's source, where it can be corrected or confirmed. Proof: browser check with the demo data; endpoint tests. (Buttons and inputs are reachable by keyboard; a full keyboard-only pass is task 083.)
- [x] **074.** (Early: re-verify at V3.) Settle a disagreement: choose which file's value shows (or, in a file that prints a row twice, which source's), with a reason. Proof: the disagreement is marked settled and stays settled across re-reads; a value stated by a file read afterwards is a new, open disagreement; the choice can be undone. From the command (`reader settle`) and from the web screen's list.
- [ ] **075.** Per-value review instead of holding the whole file: save the good pages, queue the failing ones. Proof: test with a ten-page fake where three pages fail.
- [ ] **076.** Calibrated confidence, only if earned: from the golden set, find which signals (fallback, OCR, flag kinds, fix rounds) predict a wrong value. Proof: a calibration table in the scorecard; if nothing predicts, the feature is not shipped and the document says so.
- [ ] **077.** If task 76 earns it: show a three-level mark (checked by code, read, doubtful) per value. Proof: the levels' measured error rates printed beside them.
- [ ] **078.** Corrections feed the parser: a corrected layout's next read is given the correction as an example. Proof: recorded eval showing the same mistake not repeated.
- [x] **079.** (Early: re-verify at V3.) Undo and history for every correction: an undone correction stays on the record, marked; the row goes back to the correction before it, or to what the files say. Proof: tests.
- [x] **080.** (Early: re-verify at V3.) Export what a person changed, as a report. Proof: `reader corrections --format csv`: one line per correction, confirmation or choice, with what it was, what it is now, who, why, and whether it was undone; test.
- [x] **081.** (Early: re-verify at V3.) Comments on a value, for a second reviewer: a note changes nothing about the value and is shown with it. Proof: test; shown in the web panel (`reader comment`, `reader comments`).
- [x] **082.** (Early: re-verify at V3.) Bulk actions: confirm every undisputed value of a file in one go (`reader confirm --file`). Proof: test that a value another reading disputes, and words kept with no value, are left out and listed with the reason.
- [ ] **083.** Accessibility pass on the whole web screen: labels, focus order, contrast, screen reader run. Proof: a written checklist with each item checked in a browser.
- [ ] **084.** Worked example: "Checking 500 values in ten minutes". Proof: timed by a person on the demo set, the time stated as one person's time.
- [ ] **085.** Blog draft: "A reader that tells you when it is not sure". Proof: draft in `docs/blog/`.

## May 2027: repeated reports become data

- [x] **086.** (Early: re-verify at V3.) A `series` export: one row per key per document date, from `readings`, with every field typed; nothing carried from one date to the next; a person's corrections not in it. Proof: tests; `reader series`.
- [x] **087.** (Early: re-verify at V3.) A rule for two readings of one key on one date: one row by the trust order, field by field, with a count of the readings put together; or every reading its own row when asked (`--every-reading`). Never silently. Proof: tests for each.
- [ ] **088.** Parquet output, with the schema's types and units in the file's metadata. Proof: file read back by DuckDB in a test; licence of the writer checked.
- [ ] **089.** Query the store with DuckDB in place: a documented `ATTACH` and three useful queries. Proof: a test that runs them when DuckDB is installed, skipped with a notice when not.
- [x] **090.** (Early: re-verify at V3.) Wide and long shapes: one column per field (a number with its unit beside it), or one row per field per date. Proof: both, tested.
- [x] **091.** (Early: re-verify at V3.) A made-up 12-month series: one supplier's list over a year with prices drifting, items appearing and going, one month missing, one item left off one month, and a changed layout from October. Proof: `docs/examples/a-year-of-reports/make.ts`.
- [x] **092.** (Early: re-verify at V3.) Read the 12-month series end to end. Proof: by column maps, with no model; a test checks all 69 rows of the series against what the supplier listed.
- [x] **093.** (Early: re-verify at V3.) Missing waves: say which keys have no reading on which dates between their first and last, which are not in the latest file and which are new; never fill them. Proof: `reader gaps`; tests. (A month with no file at all is not known to be missing: that needs the dates to expect, task 100.)
- [x] **094.** (Early: re-verify at V3.) Schema drift between waves: a field added, a field taken out, a type or a unit changed, a list of values changed, a changed key; detected and said once, on the first read under the changed schema. Earlier readings keep what they had; in the series a figure read under the old unit is converted where the unit table can. Proof: tests.
- [ ] **095.** A pandas and a Polars loader (`docs/python/`): one function that returns a typed frame with entity and time as the index. Proof: a script that runs in a clean virtual environment.
- [ ] **096.** A pandera schema written from a Reader schema. Proof: generated file validates the series; a deliberately wrong frame fails.
- [ ] **097.** A worked notebook: does lead time move with price within an item over the year? Entity effects with linearmodels. Proof: the notebook runs top to bottom on the made-up series; it says in plain words that this shows movement together, not cause.
- [x] **098.** (Early: re-verify at V3.) Change detection between two waves: what appeared, what went, what changed, by how much. Proof: `reader diff`; tests.
- [x] **099.** (Early: re-verify at V3.) A change report in the web screen. Proof: browser check.
- [x] **100.** (Early: re-verify at V3.) Period handling: say how often a file is expected (every month, quarter, week or day, or the dates themselves) and a date with no file is reported. (Changed while building: dates stay days; a fiscal calendar is not built, and the schema does not carry the period, the question does.) Proof: `reader gaps --every month`; tests, the made-up year's missing July among them.
- [x] **101.** (Early: re-verify at V3.) Worked example: "A year of monthly reports into one analysis-ready file". Proof: `npm run example:year` runs from a clean clone with no key.
- [x] **102.** (Early: re-verify at V3.) Use-case page for analysts in `docs/`: what the data set is, what it can and cannot support. Proof: `docs/ANALYSIS.md`, written from what the series tests prove; no analysis is claimed, because none was run.

## June 2027: any model, or none online

- [ ] **103.** Write the provider contract: what `sandbox` and `page` must do, as a test suite any provider must pass. Proof: the stand-in and the first provider pass it.
- [ ] **104.** A second hosted vendor, behind the same two functions. Proof: contract suite; eval scores beside the first vendor's.
- [ ] **105.** A local-model provider (through an OpenAI-compatible local server). Proof: contract suite; eval scores, however poor, published.
- [ ] **106.** A sandbox for running a kept parser on the user's machine: no network, no files but its input, a time and memory limit. Proof: a written threat model; tests that try to read a secret file, open a socket, and run forever.
- [ ] **107.** Run kept parsers locally by default when the sandbox is available, so a known layout makes no model call. Proof: test that a cache hit makes zero model calls; rows equal to the sandbox run's.
- [ ] **108.** The model writes the parser locally too (no vendor sandbox needed): a tool loop where the model's code runs in our sandbox. Proof: contract suite on a provider with no code execution of its own.
- [ ] **109.** A parser that fails its checks locally falls back to the model, and says so. Proof: test.
- [x] **110.** (Early: re-verify at V3.) Parsers as files a person can read, diff and sign off: `reader parsers list|show|approve|forget`. Proof: tests.
- [ ] **111.** Share parsers: export and import a parser with its fingerprint and schema hash, and never run an imported one outside the sandbox. Proof: tests.
- [x] **112.** (Early: re-verify at V3.) Fully offline mode: a flag that refuses any network call, for use with a local model. Proof: a test that fails if a socket opens.
- [ ] **113.** Per-provider cost and time in the scorecard. Proof: scorecard.
- [ ] **114.** Choose a model per step: a cheaper one for the page fallback. Proof: setting; eval before and after.
- [ ] **115.** Send less: for a known layout, send only the pages the fingerprint cannot explain. Proof: token counts before and after on the 12-month series.
- [x] **116.** (Early: re-verify at V3.) Document what leaves the machine, per provider, in `SECURITY.md`. Proof: a table checked against the code by a test that lists every outbound host.
- [ ] **117.** A second review of prompt-injection risk with the local parser path. Proof: twelve hostile made-up documents in the golden set; none changes anything but its own rows.
- [ ] **118.** Worked example: "Reading files that may not leave the building". Proof: runs offline.
- [ ] **119.** Blog draft: "A parser per layout: why we let the model write code once instead of reading every page forever", with the measured saving or the measured lack of one. Proof: draft.

## July 2027: volume

- [ ] **120.** A job queue on disk: many files queued, read one or several at a time by setting, each resumable. Proof: tests; a kill mid-read and a restart. **Partly done (2026-11-29, early):** `reader queue add`, `run` and `list`; a kill mid-read and a restart are tested. Still open: several files at a time; reads go one at a time.
- [x] **121.** (Early: re-verify at V3.) (Brought forward.) `reader watch <folder>`: read what arrives, move what is read to `done/` and what is not to `failed/` with a note saying why. A file is read by the folder's column map, or by a map saved for its layout (no model), or by the model. A file still being copied in waits until its size stops changing. Proof: tests with a temp folder.
- [ ] **122.** Batch reading by layout: group files by fingerprint, write one parser, run it over the group. Proof: one model call for twenty files of one made-up layout.
- [ ] **123.** Postgres as a store, behind the same store tests. Proof: the store suite passes on both; run against a local Postgres in a container.
- [ ] **124.** Migrations for the store, numbered and reversible. Proof: upgrade and downgrade tests from version 0.1.0's database.
- [ ] **125.** A progress view in the web screen and the command. Proof: browser check; test.
- [ ] **126.** Backpressure and limits: rate limits respected, a daily spend cap. Proof: tests with a fake clock.
- [x] **127.** (Early: re-verify at V3.) A soak test: a thousand made-up files across fifty layouts. Proof: the run's numbers (time, memory, failures) in `docs/`, as measured on the named machine.
- [ ] **128.** Find the slow parts with a profiler and fix the worst three. Proof: before and after numbers.
- [x] **129.** (Early: re-verify at V3.) (Brought forward.) Duplicate and near-duplicate files: the same report saved twice under other bytes is found by its text and said on the read; nothing is merged or removed for it. Proof: test. (Files that are nearly but not exactly the same text are not found.)
- [x] **130.** (Early: re-verify at V3.) Structured logs and a metrics endpoint. Proof: tests.
- [x] **131.** (Early: re-verify at V3.) (Brought forward.) Clean-up: delete a document and everything read from it (`reader forget <file> --yes`); delete every file added before a date (`--older-than`). Rows it fed are put together again from the files that are left; a person's corrections are kept. Proof: tests that no row, no page, no run and no file of it is left.
- [x] **132.** (Early: re-verify at V3.) (Brought forward.) Back up and restore the store: `reader backup <folder>` makes a whole, consistent copy (the database, the original files, the saved maps) while Reader runs; `reader restore` puts one back into a folder that holds no store, never over one that is there. Proof: a restore test.
- [ ] **133.** Run on Linux and Windows in a CI matrix. Proof: green runs; `KNOWN_ISSUES.md` item 4 closed.
- [ ] **134.** A container image and a compose file. Proof: the demo runs in the container.
- [ ] **135.** Worked example: "A shared inbox of supplier files, read overnight". Proof: runs from a clean clone.
- [ ] **136.** Operations guide in `docs/`. Proof: followed by someone who did not write it.

## August 2027: controls an enterprise needs

- [ ] **137.** Sign-in for the web screen and API tokens for the API. Proof: tests; nothing answers without one when the setting is on.
- [ ] **138.** Roles: reader, reviewer, admin. Proof: a test per action per role.
- [ ] **139.** An audit log that cannot be edited through the tool: who read, viewed, corrected, exported and deleted. Proof: tests; a tamper check.
- [ ] **140.** Workspaces: data of one team kept apart from another's. Proof: tests that try to cross.
- [ ] **141.** Encryption at rest for the store and the original files. Proof: a test that the bytes on disk are not the file.
- [ ] **142.** Retention rules per workspace. Proof: tests with a fake clock.
- [ ] **143.** Redaction before a file leaves: mask patterns the user lists in the text sent to the model, and say what was masked. Proof: tests; the masked text never appears in an outbound request.
- [ ] **144.** Single sign-on (OIDC). Proof: test against a local identity server.
- [ ] **145.** A written data-flow diagram and a list of sub-processors per provider. Proof: `docs/DATA-FLOW.md`, checked against task 115's host list.
- [ ] **146.** A security review by someone other than the author. Proof: findings and fixes published in `docs/security/`.
- [ ] **147.** Dependency audit in CI and a software bill of materials per release. Proof: the files; a failing audit blocks a merge. **Partly done (2026-12-04):** `sbom.cdx.json` is made from the lock file and checked by every ship; `scripts/local-check.sh` fails on a high or critical advisory. Still open: nothing blocks a merge, and there has been no release.
- [ ] **148.** A deployment guide for a private network. Proof: followed on a clean machine.
- [ ] **149.** An admin page: users, keys, spend, storage. Proof: browser check.
- [ ] **150.** Legal hold: stop deletion for named documents. Proof: tests.
- [ ] **151.** Use-case pages for three regulated settings, each saying plainly what Reader does not do for compliance. Proof: pages reviewed.
- [ ] **152.** Blog draft: "What 'enterprise ready' honestly means for an open-source tool". Proof: draft.

## September 2027: where files live

- [ ] **153.** Read from object storage (S3-compatible). Proof: test against a local stand-in server.
- [ ] **154.** Read from an email inbox: attachments in, a reply with the result. Proof: test against a local mail server.
- [ ] **155.** Send rows to a webhook when a read finishes. Proof: test.
- [ ] **156.** Send rows to a warehouse table (Postgres first, one cloud warehouse second). Proof: tests.
- [ ] **157.** A REST API with a published OpenAPI description. Proof: the description generated from the code; a contract test.
- [ ] **158.** A Python client. Proof: published to a test index; its own tests.
- [ ] **159.** An MCP server so an AI assistant can read a file with Reader and get rows with sources. Proof: test with an MCP client.
- [ ] **160.** A command for spreadsheets users: `reader to-xlsx`, a workbook with a sheet of rows and a sheet of sources. Proof: test.
- [ ] **161.** A browser extension or bookmarklet is out of scope; write down why. Proof: a paragraph in `docs/`.
- [ ] **162.** Connectors for two shared-drive products, read-only. Proof: tests against recorded responses.
- [ ] **163.** Use Reader as a step in a pipeline tool (one orchestrator). Proof: an example that runs.
- [ ] **164.** A plug-in point for file kinds and for outputs. Proof: one of each built as a plug-in.
- [ ] **165.** HTML and email bodies as file kinds. Proof: made-up files in the golden set.
- [ ] **166.** Images of documents (through the OCR plug-in). Proof: made-up files.
- [ ] **167.** Worked example: "From an inbox to a dashboard". Proof: runs.
- [ ] **168.** Integration guide for product builders. Proof: followed by building the example from scratch.

## October 2027: schemas for real work

- [ ] **169.** Schema versions: a schema carries a version; rows remember which one read them. Proof: tests.
- [ ] **170.** Migrate stored rows when a schema changes: add, rename, retype with a rule. Proof: tests.
- [ ] **171.** Nested rows: a document with a header and lines (an invoice and its lines) as two linked tables. Proof: `invoice` and `invoice_lines` read from one made-up file.
- [ ] **172.** Field rules the user writes: a range, a pattern, a cross-field check, each a flag, never a correction. Proof: tests.
- [ ] **173.** A schema designer in the web screen: build one from a sample file's headings by hand. Proof: browser check.
- [ ] **174.** Suggest a schema from sample files, for a person to edit: clearly a draft, never used unreviewed. Proof: recorded eval; the draft is not usable until saved by a person.
- [ ] **175.** Ten schemas for finance and operations documents, each with three made-up files and a score. Proof: in the golden set.
- [ ] **176.** Ten schemas for other fields (logistics, property, lab, HR, energy), each with files and a score. Proof: as above.
- [ ] **177.** More units: currency codes kept as units, temperature, pressure, data sizes, each sourced. Proof: unit tests with the source of every factor.
- [ ] **178.** A custom unit table per schema. Proof: tests.
- [ ] **179.** Languages: documents in five languages in the golden set; number and date formats per locale. Proof: scores per language.
- [ ] **180.** A schema gallery page generated from the folder. Proof: generated file in `docs/`.
- [ ] **181.** Contributor path for schemas: template, checklist, review rules. Proof: one schema added by following only the document.
- [ ] **182.** Consumer use cases, written honestly: household bills, bank statements, receipts, with made-up files. Proof: three worked examples that run.
- [ ] **183.** Use cases for startups: three product patterns built on Reader, each a small example app. Proof: each runs.
- [ ] **184.** Blog draft: "Twenty schemas, and what we learned writing them". Proof: draft.

## November 2027: 1.0

- [ ] **185.** Freeze the library API and the store format; write the stability promise. Proof: `docs/STABILITY.md`; an API snapshot test.
- [ ] **186.** A documentation site built from `docs/`. Proof: builds locally with no warnings.
- [ ] **187.** An upgrade guide from every earlier version. Proof: followed on a 0.1.0 store.
- [ ] **188.** Release the benchmark: the golden set, the scorer and the scorecards, so anyone can re-run them. Proof: runs from a clean clone with recordings; instructions for a live run.
- [ ] **189.** Run the benchmark on two other open tools, by their own instructions, and publish how it was run. Proof: the method and the numbers; each project told before publication.
- [ ] **190.** Close or restate every line of `KNOWN_ISSUES.md`. Proof: the file.
- [ ] **191.** Final licence review of every dependency and model weight. Proof: report.
- [ ] **192.** Final real-name and secret sweep over the whole history (the owner's list, the owner's run). Proof: his sign-off line in `STATUS.md`.
- [ ] **193.** Choose the final name; check the package indexes and trademarks. Proof: a note with what was searched.
- [ ] **194.** A governance note: who decides, how to propose a change, how security reports are handled. Proof: files.
- [ ] **195.** A two-minute demo video script and a screenshot set from the made-up data. Proof: files in `docs/`.
- [ ] **196.** The launch post, final, in the owner's voice, with every figure from the benchmark. Proof: draft approved by him.
- [ ] **197.** A "good first issue" list of twenty real small tasks. Proof: the list.
- [ ] **198.** Publish, on the owner's yes only: repository public, packages released, site up. Proof: his written yes recorded first.
- [ ] **199.** A support plan for the first month after launch. Proof: document.
- [ ] **200.** Write the next year's roadmap from what was learned. Proof: `ROADMAP.md` for 2028.
