# Evidence

Made by `node scripts/evidence.mjs` from `TASKS.md` and the tests. Do not edit it by hand.

For every ticked task: the test that proves it, by file and title, or the other proof where there is no such test.
Run them all with `npm test`. A proof that says "checked by hand" was looked at once by a person or an agent and
cannot be re-run from this file; it is weaker than a test and is marked so that nobody takes it for one.

**Last full check:** 2026-12-04, `npm test`: 174 pass, 0 fail (Node v22.20.0, Darwin); type check, linter, format check, boundary, word-decision, catch-and-delete, settings and README-claims checks and scan clean. It is the check of the commit that carries this file.

85 of 200 tasks are ticked. 174 tests; 93 of them guard behaviour that no single task names.

What a tick does not mean: that a real model has read anything. No test here calls a model. See `KNOWN_ISSUES.md` item 1.

### 001

Print the exact instruction and file list a read would send, with no call made (`reader read --dry-run`). Proof: a test that the dry run makes no model call and prints the schema's fields.

- `test/month1.test.ts`: "task 001: a dry run shows what would be sent, makes no model call and stores nothing"

### 002

Record on every run what the model reported using: input, output and cached tokens, and the model's name. Proof: columns on `runs`, filled by the stand-in with zeros and tested.

- `test/month1.test.ts`: "tasks 002 and 003: what the model said it used is on the run, with an estimate that is called one"

### 003

A price table in one file (`src/model/prices.ts`), dated and sourced, that turns tokens into an estimated cost per run; say "estimate" wherever it is shown. Proof: unit test; the source link in the file.

- `test/month1.test.ts`: "tasks 002 and 003: what the model said it used is on the run, with an estimate that is called one"

### 004

`reader runs --detail <id>`: one run's stages, times, tokens, estimated cost and every flag. Proof: test on a stand-in run.

- `test/month1.test.ts`: "tasks 004 and 005: one run in plain words, and a dated record that holds no value from the file"

### 005

A run log writer: `reader read --log docs/runs/` saves a dated Markdown record of a read (file, schema, status, times, flags; never file contents). Proof: test; one stand-in log committed.

- `test/month1.test.ts`: "tasks 004 and 005: one run in plain words, and a dated record that holds no value from the file"

### 006

A spending guard: `READER_MAX_USD_PER_READ` ends a call when the stream's running estimate passes it, makes no further call once a read has reached it, and will not start a read on a model with no price on file. (Changed...

- `test/month1.test.ts`: "task 006: the spending cap stops further calls once a read's estimate reaches it, and will not start a read it cannot price"

### 007

A connection check: `reader doctor` says whether a key is set, whether the vendor answers and knows the model, and whether its files service answers, without reading any file or using tokens. Whether the key may run code...

- `test/month1.test.ts`: "task 007: the doctor says what it checked, what failed, and what it cannot know without a read"

### 008

(Needs a key.) Read example file 1 with the real model. Proof: run log committed; `KNOWN_ISSUES.md` item 1 rewritten with exactly what happened.

- `test/vendor.test.ts`: "tasks 008, 009 and 010: the real model's recorded answers for two made-up price lists replay to the right rows, with no call"

### 009

(Needs a key.) Fix whatever task 8 breaks in `src/model/anthropic.ts` (output folder, file ids, paused turns). Proof: a second run log that ends "saved".

- `test/vendor.test.ts`: "tasks 008, 009 and 010: the real model's recorded answers for two made-up price lists replay to the right rows, with no call"

### 010

(Needs a key.) Read example file 4 and confirm the kept parser is used. Proof: run log shows the cache hit and both times side by side.

- `test/vendor.test.ts`: "tasks 008, 009 and 010: the real model's recorded answers for two made-up price lists replay to the right rows, with no call"

### 013

Compare a live read's rows with an answer key automatically (`reader compare <run> <key.json>`): right, wrong, missed, extra. Proof: test with made-up keys for example files 1 to 4.

- `test/score.test.ts`: "task 013: every field lands in exactly one of right, kept raw, wrong, missed, invented"
- `test/score.test.ts`: "task 013: rows the read lacks are missed, rows it adds are invented, a second printing pairs with the second"

### 014

Answer keys for the nine example files, generated from `examples/make.ts` so they cannot drift. Proof: a test that the stand-in scores full marks against them.

- `test/score.test.ts`: "task 014: the answer keys on disk are the ones the example data gives, and the stand-in scores full marks on all nine files"

### 015

Retry rules for the model edge: which errors are tried again, how many times, and what the user is told. Proof: tests with a fake client for rate limit, overload, timeout and refusal.

- `test/month1.test.ts`: "task 015: each kind of model error is said in one plain sentence, with whether trying again can help"

### 016

Write `docs/FIRST-REAL-READ.md`: what happened in month 1, with the measured times and costs, and nothing rounded in our favour. Proof: the file, every figure traceable to a run log.

- `test/vendor.test.ts`: "tasks 016 and 017: the figures written up are what replaying the recorded real answers gives, scored against the keys"

### 017

Replace the README's "no figure" limits with the measured ones, or keep "not measured" where month 1 did not measure. Proof: README diff reviewed against the run logs.

- `test/vendor.test.ts`: "tasks 016 and 017: the figures written up are what replaying the recorded real answers gives, scored against the keys"

### 018

(Early: re-verify at V2.) Define the score: per value, one of right, wrong, missed (stated in the file, not read), invented (read, not in the file), and kept-raw. Write it down in `docs/EVAL.md`. Proof: the document and ...

- docs/EVAL.md (the definition); the scorer's own cases are the tests named for task 013

### 019

(Early: re-verify at V2.) A golden-set format: a folder per document with a `case.json` naming the file, the schema and the answer key. Proof: loader with tests; the nine example files listed in it (their files stay in `...

- `test/eval.test.ts`: "task 019: the golden set loads, and its keys for the example files are the keys the example data gives"

### 020

(Early: re-verify at V2.) A generator library for made-up documents (`eval/make/`): tables, forms, letters, with knobs for noise. Proof: three generators with tests that the answer key matches what was drawn.

- `test/eval.test.ts`: "tasks 020 to 023: thirty made-up documents, ten per schema, each a layout of its own; every key is the one its spec gives and every stated value is on the page"
- `test/eval.test.ts`: "task 020: a unit printed in pounds or weeks is keyed in the schema's unit, and a spec that leaves a value off the page fails its own check"

### 021

(Early: re-verify at V2.) Ten made-up invoice layouts with keys, for `invoice_lines`. Proof: files and keys committed; the generator's own check passes.

- `test/eval.test.ts`: "tasks 020 to 023: thirty made-up documents, ten per schema, each a layout of its own; every key is the one its spec gives and every stated value is on the page"

### 022

(Early: re-verify at V2.) Ten made-up inspection and test-sheet layouts with keys, for `equipment_readings`. Proof: as above.

- `test/eval.test.ts`: "tasks 020 to 023: thirty made-up documents, ten per schema, each a layout of its own; every key is the one its spec gives and every stated value is on the page"

### 023

(Early: re-verify at V2.) Ten more price-list and stock layouts with keys, including two that are deliberately awful. Proof: as above.

- `test/eval.test.ts`: "tasks 020 to 023: thirty made-up documents, ten per schema, each a layout of its own; every key is the one its spec gives and every stated value is on the page"

### 024

(Early: re-verify at V2.) `npm run eval`: read the golden set with the chosen model and write a scorecard (Markdown and JSON). Proof: runs with the stand-in on the layouts it knows; test of the report writer.

- `test/eval.test.ts`: "task 024: the eval reads the golden set and writes a scorecard; the committed stand-in card is what a fresh run gives"
- `test/eval.test.ts`: "task 024: a model that invents, misses and gets one wrong is scored as that, and a file read that should be refused is counted"

### 025

(Early: re-verify at V2.) A recorded-model mode: save a live model's hand-backs to disk and replay them, so the eval can re-run with no key and no cost. Proof: test that a replay gives the same rows as the recording.

- `test/eval.test.ts`: "task 025: a model's answers are recorded and played back with no call; a replay gives the same rows and the same scorecard"

### 026

(Early: re-verify at V2.) (Needs a key.) Record hand-backs for the whole golden set. Proof: recordings committed (they contain only made-up data); the first real scorecard committed.

- eval/recordings: the model's answer for each of the 49 documents that are read (the other two are refused before any call)
- eval/scorecards/real-claude-opus-5-5-2026-12-04T1919.md, the scorecard of those answers

### 027

(Early: re-verify at V2.) A regression gate: the eval on recordings runs in `npm test`; a drop in right values fails. Proof: a test that a deliberately broken check fails the gate.

- `test/mapread.test.ts`: "task 027: the gate bites. A reader that gets one thing wrong, or invents one value, no longer gives the committed scorecard"

### 028

(Early: re-verify at V2.) Score "invented" hardest: a dedicated list of traps (a blank cell under a filled one, a total that could be computed, a unit implied by a neighbour). Proof: twelve trap documents with keys.

- `test/eval.test.ts`: "task 028: twelve traps, each with a dull right answer: what is printed, as printed, and not stated for the rest"

### 029

(Early: re-verify at V2.) Measure the fingerprint: over the golden set, how often two files of one template match, and how often two different layouts collide. Proof: numbers in the scorecard; `KNOWN_ISSUES.md` item 12 u...

- `test/eval.test.ts`: "tasks 029 and 049: the fingerprint is measured on thirty layouts and their twins, and the committed count is what a fresh count gives"

### 031

(Early: re-verify at V2.) A scorecard page in the web screen, read from the last eval. Proof: browser check at desktop and phone width; test of the endpoint.

- `test/web.test.ts`: "tasks 031 and 034: the screen gives each scorecard as its file has it, says so when there is none, and the README's section is made from the same files"

### 032

(Early: re-verify at V2.) Blog draft: "How we score a document reader, and why 'invented' is the number that matters" in `docs/blog/`. Proof: the draft, every figure from a scorecard.

- `test/eval.test.ts`: "task 032: every figure in the draft post is on a scorecard or in the write-up of the first real reads"

### 033

(Early: re-verify at V2.) `docs/EVAL.md` section for contributors: how to add a document to the golden set. Proof: a contributor's dry run by following only the document.

- `test/eval.test.ts`: "task 033: the steps in docs/EVAL.md for adding a document work as written, and a wrong key is caught"

### 034

(Early: re-verify at V2.) Publish the month's scorecard in the README, good and bad. Proof: README section generated from the JSON, with a test that they agree.

- `test/web.test.ts`: "tasks 031 and 034: the screen gives each scorecard as its file has it, says so when there is none, and the README's section is made from the same files"

### 037

(Early: re-verify at V2.) Many sheets: each sheet a page, named in every value's source. Proof: a three-sheet made-up workbook; values cite the sheet name.

- `test/mapread.test.ts`: "task 037: each sheet of a workbook is a page of its own, and a value says which sheet it is from"

### 038

(Early: re-verify at V2.) Cell addresses as the source for sheet and CSV values (`D9`, shown as `Stock!D9` with the sheet's name) alongside the page. Proof: a stored column per field (`<field>__cell`), in the exports and...

- `test/mapread.test.ts`: "task 038: a value read from a sheet or a CSV carries its cell, through the check, the store and the exports"

### 039

(Early: re-verify at V2.) Merged cells down a column carry their value to the rows they cover, and each such merge is named in a flag as the sheet's own statement (not a guess). A cell merged across columns still gives i...

- `test/sheets.test.ts`: "tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date"
- `test/sheets.test.ts`: "tasks 039 to 041: what the workbook has to say about itself is on the read, and the merged-down group reaches every row"

### 040

(Early: re-verify at V2.) Formulas: the result the sheet stored is read and never worked out again; the count of formula cells and the first one are named; a formula with no stored result reads as empty and is named with...

- `test/sheets.test.ts`: "tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date"
- `test/sheets.test.ts`: "tasks 039 to 041: what the workbook has to say about itself is on the read, and the merged-down group reaches every row"

### 041

(Early: re-verify at V2.) Hidden rows, hidden columns and hidden sheets: read like any other, and each named in a flag. Proof: test workbook.

- `test/sheets.test.ts`: "tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date"
- `test/sheets.test.ts`: "tasks 039 to 041: what the workbook has to say about itself is on the read, and the merged-down group reaches every row"

### 042

(Early: re-verify at V2.) Dates and numbers as the sheet formats them: a date cell is a date, a percent is a percent, a number kept as text is read as written and counted in a flag. Proof: test workbook with each case.

- `test/sheets.test.ts`: "tasks 042 and 043: a number is given as the sheet shows it, for the plain formats; any other format gives the number"
- `test/sheets.test.ts`: "tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date"

### 043

(Early: re-verify at V2.) Currency and number formats in raw: the raw keeps what the user saw ("$1,204.50"), not the stored float, for the plain formats (a currency sign, thousands separators, fixed decimals, percent). A...

- `test/sheets.test.ts`: "tasks 042 and 043: a number is given as the sheet shows it, for the plain formats; any other format gives the number"
- `test/sheets.test.ts`: "tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date"

### 044

(Early: re-verify at V2.) (Brought forward to November 2026.) The no-model path: a sheet, CSV or text table is read by code alone from the user's own column map (headings to fields, units, the words for yes and no, a dat...

- `test/mapread.test.ts`: "task 044: a day is read by the one format the map names, and by no other"
- `test/mapread.test.ts`: "task 044: a cell is typed by its field and the map, or kept as words with no value; nothing is guessed"
- `test/mapread.test.ts`: "task 044: the row of headings is found wherever it sits; lines that are not rows are passed over and named"
- `test/mapread.test.ts`: "task 044: separators, a fixed-width table with an empty cell, a file with no headings, and facts printed once above the table"
- `test/mapread.test.ts`: "task 044: a map that cannot be used says why"
- `test/mapread.test.ts`: "task 044: a read by map makes no model call, keeps no parser, and goes through the same check, save and conflicts as any read"
- `test/mapread.test.ts`: "task 044: the golden sheets, CSVs and text tables read by their maps; the committed scorecard is what a fresh run gives"

### 045

(Early: re-verify at V2.) (Brought forward.) A column-map builder in the web screen: it shows the file's first lines, the user picks the heading line and ties each field to a heading (with its unit, unit words, the words...

- test/web.test.ts: the peek, read-by-map and saved-map endpoints
- checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)

### 047

(Early: re-verify at V2.) CSV dialects: semicolon and tab separators, quoted newlines, a byte-order mark, Latin-1. Proof: one made-up file each.

- `test/mapread.test.ts`: "task 047: CSV dialects. A byte-order mark, an older Windows encoding, UTF-16, and a line break inside a quoted cell"

### 048

(Early: re-verify at V2.) Totals and subtotals: never rows; checked against the rows when the file prints them, and a mismatch flagged. With a column map the user names the count line and each total line (`stated`); the ...

- `test/mapread.test.ts`: "task 048: a total is never a row; the file's own count and totals are checked against the rows, and a difference is said"

### 049

(Early: re-verify at V2.) A sturdier fingerprint for one-page files: the heading row's shape wherever it sits, not the first six lines. Proof: collision and match rates before and after, from the January measure.

- `test/eval.test.ts`: "tasks 029 and 049: the fingerprint is measured on thirty layouts and their twins, and the committed count is what a fresh count gives"

### 050

(Early: re-verify at V2.) Spreadsheet section of the eval at the month's target, or a written account of why not. Proof: scorecard.

- docs/SPREADSHEETS.md, each line of which names its test or scorecard

### 051

(Early: re-verify at V2.) Worked example in `docs/examples/`: "Twelve suppliers, twelve spreadsheets, one table", with made-up files. Proof: the example runs from a clean clone by its own instructions.

- `test/sheets.test.ts`: "task 051: the worked example. Twelve suppliers' lists in twelve layouts become one table, with no model"

### 052

(Early: re-verify at V2.) Keep word positions when reading PDF text (pdf.js gives them, as runs of words with their place). Proof: each PDF page's runs stored (`page_runs`); test on example file 1 against where its maker...

- `test/pdfboxes.test.ts`: "task 052: a PDF's words are kept with their places, page by page, measured from the top left"

### 053

(Early: re-verify at V2.) Bounding boxes for values: find the raw words on the page and give their box, settled by the row's key. Proof: every stated value in example files 1, 3 and 4 is boxed (86, 17 and 64 values); on ...

- `test/pdfboxes.test.ts`: "task 053: a value's box is settled by its row's key; a figure inside a longer figure is not it; what cannot be settled has no box"
- `test/pdfboxes.test.ts`: "task 053: on the example price list every stated value is boxed, and each box sits in its own column on its own row"
- `test/pdfboxes.test.ts`: "task 053: boxes on the survey (values inside sentences, a second page), and none for a sheet"

### 054

(Early: re-verify at V2.) Render a page to an image for the viewer, on the user's machine. Proof: an endpoint that returns a page's picture as a PNG, made from the file as it was given and not kept; the renderer is the P...

- test/web.test.ts: /api/page.png returns a PNG for a PDF on file and refuses anything else

### 055

(Early: re-verify at V2.) The web panel shows the page's picture with the value boxed on it, beside the page text; if the picture cannot be made, the page drawn from its words stands in. Proof: browser check, desktop and...

- test/web.test.ts: the source endpoint returns the box and the page's words
- checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)

### 058

(Early: re-verify at V2.) Rotated pages and landscape tables. Proof: a made-up page stored sideways and marked to be turned is read; its words are placed as the page is shown, every run inside the page, so a box lands on...

- `test/pdfboxes.test.ts`: "task 058: a page stored sideways and marked to be turned is read, and its words are placed as the page is shown"

### 063

(Early: re-verify at V2.) Password-protected and damaged PDFs: one plain sentence each. Proof: tests.

- `test/pdfboxes.test.ts`: "task 063: a PDF locked by a password, and a PDF cut off part way, each say what is wrong in one sentence; one that only limits printing is read"

### 064

(Early: re-verify at V2.) Forms: values typed into a PDF's form fields are read from the fields, by the field's name, added under the page's text; a field left blank says so; a typed value can be boxed where its field is...

- `test/pdfboxes.test.ts`: "task 064: what is typed into a fillable PDF's fields is read from the fields, by name, and can be boxed"

### 065

(Early: re-verify at V2.) Footnotes and units in headings ("all figures in thousands"): carried to the values as basis, never multiplied silently. Proof: by column map on the trap sheet, the figure stays as printed and i...

- `test/mapread.test.ts`: "task 065: a heading that says figures are in thousands is carried as the basis of each figure; the figure stays as printed"

### 066

(Early: re-verify at V2.) Word files (`.docx`): text and tables read (a table's rows as lines of cells, so a column map reads it like a sheet); tracked changes read as accepted, and said. Proof: a made-up file built by h...

- `test/docx.test.ts`: "task 066: a Word file's words in order, each table row a line of cells, tracked changes read as accepted and said"
- `test/docx.test.ts`: "task 066: a table in a Word file is read by a column map like a sheet; a broken or old Word file says so in one sentence"

### 069

(Early: re-verify at V3.) A corrections table: field, old value, new value, who, when, why; never an overwrite of a reading. A correction is checked against its field like any value and refused with the reason when it do...

- `test/corrections.test.ts`: "tasks 069 and 070: a person's correction shows over every file, is kept with who and why, and never changes a reading"
- `test/corrections.test.ts`: "task 069: a correction is checked like any value, and one that does not fit is refused with the reason"

### 070

(Early: re-verify at V3.) A correction is a source that outranks every file. When a newer file is read the correction still shows, and each file that states something else is recorded as disagreeing with it. Proof: tests...

- `test/corrections.test.ts`: "tasks 069 and 070: a person's correction shows over every file, is kept with who and why, and never changes a reading"

### 071

(Early: re-verify at V3.) Correct a value from the web panel (and confirm one). Proof: browser check at desktop and phone width; endpoint tests; a correction survives a re-read of the same file (store test).

- test/web.test.ts: /api/correct, /api/confirm and /api/undo
- checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)

### 072

(Early: re-verify at V3.) Confirm a value ("I checked this"): stored, shown (`<field>__by`), exportable. The mark holds for as long as that same value shows; when a newer file shows another, the mark comes off and the co...

- `test/corrections.test.ts`: "task 072: a confirmed value says so for as long as that value shows; when a newer file shows another, the mark comes off and it is said"

### 073

(Early: re-verify at V3.) A review queue: every value kept as words with no typed value, and the flags of each file's last read, as a list to work through ("To check"); the disagreements are listed beside it. Each item o...

- test/web.test.ts: /api/review lists values kept as words and flagged files, and an item leaves the list once corrected
- checked by hand in a browser on 2026-11-21 (not repeatable from this file)

### 074

(Early: re-verify at V3.) Settle a disagreement: choose which file's value shows (or, in a file that prints a row twice, which source's), with a reason. Proof: the disagreement is marked settled and stays settled across ...

- `test/corrections.test.ts`: "task 074: a disagreement is settled by choosing which file's value shows; it stays settled across re-reads, and a value no file had stated then stays open"
- `test/corrections.test.ts`: "task 074: a file that prints a row twice is settled by naming the source inside it; a correction settles every disagreement on its field"

### 079

(Early: re-verify at V3.) Undo and history for every correction: an undone correction stays on the record, marked; the row goes back to the correction before it, or to what the files say. Proof: tests.

- `test/corrections.test.ts`: "task 079: a correction can be undone; it stays on the record, and the row goes back to what the files say"

### 080

(Early: re-verify at V3.) Export what a person changed, as a report. Proof: `reader corrections --format csv`: one line per correction, confirmation or choice, with what it was, what it is now, who, why, and whether it w...

- `test/corrections.test.ts`: "task 080: what a person changed, as a report: one line each, with what it was and what it is now"

### 081

(Early: re-verify at V3.) Comments on a value, for a second reviewer: a note changes nothing about the value and is shown with it. Proof: test; shown in the web panel (`reader comment`, `reader comments`).

- `test/corrections.test.ts`: "tasks 081 and 082: a note left on a value; every undisputed value of a file confirmed in one go, the disputed and the untyped left for a person"

### 082

(Early: re-verify at V3.) Bulk actions: confirm every undisputed value of a file in one go (`reader confirm --file`). Proof: test that a value another reading disputes, and words kept with no value, are left out and list...

- `test/corrections.test.ts`: "tasks 081 and 082: a note left on a value; every undisputed value of a file confirmed in one go, the disputed and the untyped left for a person"

### 086

(Early: re-verify at V3.) A `series` export: one row per key per document date, from `readings`, with every field typed; nothing carried from one date to the next; a person's corrections not in it. Proof: tests; `reader ...

- `test/series.test.ts`: "task 086: the series is one row per key per date, as the files stated it; nothing is carried from one date to the next"

### 087

(Early: re-verify at V3.) A rule for two readings of one key on one date: one row by the trust order, field by field, with a count of the readings put together; or every reading its own row when asked (`--every-reading`)...

- `test/series.test.ts`: "task 087: two readings of one key on one date are one row by the trust order, field by field, or every reading when asked"

### 090

(Early: re-verify at V3.) Wide and long shapes: one column per field (a number with its unit beside it), or one row per field per date. Proof: both, tested.

- `test/series.test.ts`: "task 090: the series as CSV, wide (a column per field, a number with its unit) and long (a line per field)"

### 091

(Early: re-verify at V3.) A made-up 12-month series: one supplier's list over a year with prices drifting, items appearing and going, one month missing, one item left off one month, and a changed layout from October. Pro...

- `test/series.test.ts`: "tasks 091, 092 and 101: a made-up year of monthly lists, with a layout change, a missing month, an item added and one dropped, read end to end"

### 092

(Early: re-verify at V3.) Read the 12-month series end to end. Proof: by column maps, with no model; a test checks all 69 rows of the series against what the supplier listed.

- `test/series.test.ts`: "tasks 091, 092 and 101: a made-up year of monthly lists, with a layout change, a missing month, an item added and one dropped, read end to end"

### 093

(Early: re-verify at V3.) Missing waves: say which keys have no reading on which dates between their first and last, which are not in the latest file and which are new; never fill them. Proof: `reader gaps`; tests. (A mo...

- `test/series.test.ts`: "tasks 093 and 098: holes in the series are reported and never filled; what changed between two dates is said"

### 094

(Early: re-verify at V3.) Schema drift between waves: a field added, a field taken out, a type or a unit changed, a list of values changed, a changed key; detected and said once, on the first read under the changed schem...

- `test/series.test.ts`: "task 094: a schema that changed since the last read is said on the read; earlier readings keep what they had, and the series converts a changed unit"

### 098

(Early: re-verify at V3.) Change detection between two waves: what appeared, what went, what changed, by how much. Proof: `reader diff`; tests.

- `test/series.test.ts`: "tasks 093 and 098: holes in the series are reported and never filled; what changed between two dates is said"

### 099

(Early: re-verify at V3.) A change report in the web screen. Proof: browser check.

- `test/web.test.ts`: "tasks 099 and 130: the screen shows what changed between two dates, and /metrics gives counts with no name or value"

### 100

(Early: re-verify at V3.) Period handling: say how often a file is expected (every month, quarter, week or day, or the dates themselves) and a date with no file is reported. (Changed while building: dates stay days; a fi...

- `test/series.test.ts`: "task 100: say how often a file is expected, and a date with no file is reported"

### 101

(Early: re-verify at V3.) Worked example: "A year of monthly reports into one analysis-ready file". Proof: `npm run example:year` runs from a clean clone with no key.

- `test/series.test.ts`: "tasks 091, 092 and 101: a made-up year of monthly lists, with a layout change, a missing month, an item added and one dropped, read end to end"

### 102

(Early: re-verify at V3.) Use-case page for analysts in `docs/`: what the data set is, what it can and cannot support. Proof: `docs/ANALYSIS.md`, written from what the series tests prove; no analysis is claimed, because ...

- docs/ANALYSIS.md; what it says the series does is what the tests named for tasks 086, 087, 090 and 093 assert

### 110

(Early: re-verify at V3.) Parsers as files a person can read, diff and sign off: `reader parsers list|show|approve|forget`. Proof: tests.

- `test/parsers.test.ts`: "task 110: a kept parser can be listed, read, approved and set aside; a fix after the approval is said, and both texts are there to compare"

### 112

(Early: re-verify at V3.) Fully offline mode: a flag that refuses any network call, for use with a local model. Proof: a test that fails if a socket opens.

- `test/offline.test.ts`: "task 112: offline, with a key set: no model is called and the read says why; a column map still reads; only this machine is reached"
- `test/offline.test.ts`: "task 112: a READER_OFFLINE that is neither 1 nor 0 is refused, never taken for off"

### 116

(Early: re-verify at V3.) Document what leaves the machine, per provider, in `SECURITY.md`. Proof: a table checked against the code by a test that lists every outbound host.

- `test/vendor.test.ts`: "task 116: every address a call goes to is in the table of SECURITY.md, and the table names no other"

### 121

(Early: re-verify at V3.) (Brought forward.) `reader watch <folder>`: read what arrives, move what is read to `done/` and what is not to `failed/` with a note saying why. A file is read by the folder's column map, or by ...

- `test/watch.test.ts`: "task 121: files put in a folder are read and moved to done/; what cannot be read goes to failed/ with why; nothing is read twice"
- `test/watch.test.ts`: "task 121: a watched folder reads a file only once its size has stopped changing, and stops when told"

### 127

(Early: re-verify at V3.) A soak test: a thousand made-up files across fifty layouts. Proof: the run's numbers (time, memory, failures) in `docs/`, as measured on the named machine.

- `test/queue.test.ts`: "task 127: the soak run's checks pass on a hundred files, and the lookups made once per file use an index"

### 129

(Early: re-verify at V3.) (Brought forward.) Duplicate and near-duplicate files: the same report saved twice under other bytes is found by its text and said on the read; nothing is merged or removed for it. Proof: test. ...

- `test/corrections.test.ts`: "task 129: the same report saved twice (other bytes, the same text) is said on the read; nothing is merged or removed for it"

### 130

(Early: re-verify at V3.) Structured logs and a metrics endpoint. Proof: tests.

- `test/web.test.ts`: "tasks 099 and 130: the screen shows what changed between two dates, and /metrics gives counts with no name or value"

### 131

(Early: re-verify at V3.) (Brought forward.) Clean-up: delete a document and everything read from it (`reader forget <file> --yes`); delete every file added before a date (`--older-than`). Rows it fed are put together ag...

- `test/corrections.test.ts`: "task 131: a file is forgotten with everything read from it; rows it fed are put together again from what is left; nothing of it stays on disk"

### 132

(Early: re-verify at V3.) (Brought forward.) Back up and restore the store: `reader backup <folder>` makes a whole, consistent copy (the database, the original files, the saved maps) while Reader runs; `reader restore` p...

- `test/corrections.test.ts`: "task 132: a backup is a whole copy, restored into an empty folder; it never writes over a store that is there"
