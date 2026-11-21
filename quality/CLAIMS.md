# The README's claims and their proofs

Every bullet and numbered item in `README.md` has a row here. `node scripts/check-claims.mjs` fails when a bullet has no row, when a row matches no bullet, or when a named test or file is not there. It runs in the ship gate and in CI.

What the kinds mean:

- **test**: a test, by file and by words of its title, shows it. All tests run with no key.
- **file**: a file in the repository shows it.
- **limit**: the line warns of a limit or says what Reader does not do. Nothing to prove.
- **how-to**: the line tells you what to do or what a setting means; a test is named where it also claims behaviour.
- **unproven**: the line is about what happens with the real model, or about a use nobody has run. No run in this repository shows it. A test may be named for the part around it that is tested; the claim itself stands unproven, and the README says so where the line appears.

What this file does not do: it does not cover the README's running prose, only its bullets, and a named test proves what its assertions check, which a person should read before leaning on it.

| The bullet starts | Kind | Proof |
|---|---|---|
| Call for quote and TBD are not prices. | test | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" ; `test/pure.test.ts`: "a value: typed, bare, not stated, or kept as none with its raw" |
| The lead time that was not printed is not stated. | test | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" |
| 2.2 lb became 0.997903 kg | test | `test/pure.test.ts`: "a number's unit: the field's own, converted by the table, or not stored" ; `test/pure.test.ts`: "units: one measure converts, two do not" |
| Shims is not one of the schema's categories. | test | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" ; `test/pure.test.ts`: "the other types: whole number, yes or no, day, email, one of a list" |
| The survey prints item BW-1003 twice with two prices | test | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" ; `test/corrections.test.ts`: "a file that prints a row twice is settled by naming the source inside it" |
| BW-1001 has three prices in three files. | test | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" ; `test/pure.test.ts`: "trust: the newer day, then the more trusted kind, then the later read" |
| BW-1005 is priced by two files of the same day. | test | `test/hardcases.test.ts`: "two files of the same day and the same trust that disagree" ; `test/pure.test.ts`: "trust: the newer day, then the more trusted kind, then the later read" |
| Page 2 of the survey did not fit the parser. | test | `test/pipeline.test.ts`: "a flagged page is read one at a time and its rows replace the parser's" |
| The fourth file has the same layout as the first | test | `test/pipeline.test.ts`: "a parser is kept for a layout and a schema, sent back on the next read" ; `test/pure.test.ts`: "fingerprint: one template with other data matches; another layout does not" |
| Put your Anthropic API key in .env | how-to | `test/month1.test.ts`: "the doctor says what it checked, what failed, and what it cannot know without a read" |
| Write a schema, or start from one in schemas/ | how-to | `test/pure.test.ts`: "schemas: the starters load; a bad one says what is wrong" |
| row says what one row is. | how-to | `test/pure.test.ts`: "a line is never refused: unknown keys go to extras, a bad page is flagged, a key not stated gives no row key" |
| Field types: text, number, integer, boolean, date, email, enum | test | `test/pure.test.ts`: "the other types: whole number, yes or no, day, email, one of a list" |
| unit is the unit a number is stored in. | test | `test/pure.test.ts`: "a number's unit: the field's own, converted by the table, or not stored" |
| sources is optional: the kinds of file you have, most trusted first. | test | `test/pure.test.ts`: "trust: the newer day, then the more trusted kind, then the later read" |
| Check the setup, and look at what would be sent, before spending anything | test | `test/month1.test.ts`: "a dry run shows what would be sent, makes no model call and stores nothing" ; `test/month1.test.ts`: "the spending cap stops further calls once a read's estimate reaches it" |
| Read: | how-to |  |
| A database table. A local SQLite file at .reader/reader.db. | test | `test/quality.test.ts`: "every stored value has a real type" ; `test/mapread.test.ts`: "a value read from a sheet or a CSV carries its cell, through the check, the store and the exports" |
| CSV and JSON, from export. | test | `test/mapread.test.ts`: "a value read from a sheet or a CSV carries its cell, through the check, the store and the exports" |
| Text. The file's text is taken page by page. No word is cut. | test | `test/pure.test.ts`: "pages: cut at the page lines, in order; text with none is one page" ; `test/quality.test.ts`: "a long read is not cut short" |
| Layout fingerprint. A hash of the template's own words | test | `test/eval.test.ts`: "the fingerprint is measured on thirty layouts and their twins, and the committed count is what a fresh count gives" ; `eval/scorecards/fingerprint.md` |
| Parser. The model is given the file in its code sandbox | unproven | `test/pipeline.test.ts`: "the loop's cap ends the call at the round limit and hands back the newest files" |
| Check. Every line that comes back is checked in code against your schema. | test | `test/pure.test.ts`: "a line is never refused: unknown keys go to extras, a bad page is flagged" ; `test/pure.test.ts`: "a value: typed, bare, not stated, or kept as none with its raw" |
| Page fallback. A page the parser left failing is read by itself. | test | `test/pipeline.test.ts`: "a flagged page is read one at a time and its rows replace the parser's" ; `test/pipeline.test.ts`: "too many flagged pages: over ten, or over a fifth of a document longer than five pages" |
| Save. One transaction per document. | test | `test/pipeline.test.ts`: "a save that fails part way stores nothing of the document" |
| Cache. The parser is kept under the layout fingerprint and the schema. | test | `test/pipeline.test.ts`: "a parser is kept for a layout and a schema, sent back on the next read" |
| Supplier price lists and stock exports | test | `test/sheets.test.ts`: "the worked example. Twelve suppliers' lists in twelve layouts become one table, with no model" ; `docs/examples/twelve-suppliers/README.md` |
| Invoices and statements into lines you can total and check | unproven | `schemas/invoice_lines.json` |
| Inspection reports, test sheets and equipment schedules into readings | unproven | `schemas/equipment_readings.json` |
| Market reports and surveys that gather several sources | unproven | `test/pipeline.test.ts`: "the four example files, read with the stand-in model" |
| Any monthly report that arrives in the same layout with new numbers. | test | `test/series.test.ts`: "a made-up year of monthly lists, with a layout change, a missing month, an item added and one dropped, read end to end" |
| Slow and costly the first time it sees a layout. | limit |  |
| A kept parser is not free. | limit |  |
| One model vendor. | limit |  |
| No OCR of its own. | test | `test/hardcases.test.ts`: "a scan (a PDF with no text layer) is refused with a sentence about OCR, and stores nothing" |
| The real-model path is untested here. | limit |  |
| Not for decisions nobody checks. | limit |  |
| No old .xls or .doc, no images, no slides. | test | `test/hardcases.test.ts`: "an old Excel file is known by its first bytes, whatever it is called" ; `test/docx.test.ts`: "a broken or old Word file says so in one sentence" |
| One reader at a time, one machine, local disk. | limit |  |
| Your key lives in .env, which git ignores. | file | `.gitignore` ; `src/env.ts` |
| With a key set, each file you read, and its text, is uploaded to the model vendor | unproven | `src/model/anthropic.ts` |
| With no key, nothing leaves your machine. | test | `test/mapread.test.ts`: "a read by map makes no model call, keeps no parser, and goes through the same check, save and conflicts as any read" ; `test/web.test.ts`: "the web screen: this machine only, writes only from its own page, a file in and rows out" |
