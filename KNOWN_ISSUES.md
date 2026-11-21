# Known issues

Written 2026-11-20, for version 0.1.0. Nothing here is hidden to make the tool look better. "Open" means not fixed.

## Not yet proven

1. **The real-model path has never been run.** (Open, blocks any claim that Reader reads real files.) `src/model/anthropic.ts` is written against the vendor's SDK (version 1.12.0) and passes the type check. No key was used while building this repository, so no call was made. The first live read may fail on a detail the types do not show: the name of the sandbox's output folder, how files written by the sandbox come back, how a paused turn resumes. `MANUAL_TEST.md` part B is the test to run. What is tested with no key: `test/vendor.test.ts` drives this file through the vendor's real client over a pretend network (`test/fakeVendor.ts`), which shows what Reader sends and what it does with a whole answer, a refusal, a cut-off answer, a failed delete and a hung call. The pretend answers are written from the vendor's documented shapes, by us; they are not the vendor's service, and they contain no file written by a sandbox, so the hand-back of files is still untried.
2. **Two ways to read with no key, and what each proves.** The column map (`--map`, or the tick box in the web screen) is a real reader for sheets, CSVs and text tables: code reads by the user's own map. It cannot read a PDF. The stand-in model is not a reader: It is code that knows the layouts of the example files and the `price_list` schema. It proves the pipeline around the model (pages, fingerprint, cache, check, fallback, save, trust order, conflicts, exports). It proves nothing about how well a model reads a file.
3. **The two other starter schemas have never been read against.** `invoice_lines` and `equipment_readings` load and pass the schema check. No file has been read with them.
4. **Run on macOS and on Linux; never on Windows.** Built on macOS with Node 22.20. The checks and the tests also run on Linux in CI (the `node:22` image) on every push. Windows has not been tried. `setup.sh` is a POSIX shell script; on Windows use `npm install` and `npm run demo`.
5. **No measurement of speed or cost with a model.** No real-model read has been run. What has been measured, with no model: a large CSV by column map (`docs/PERFORMANCE.md`).
5a. **Memory grows with the file.** A whole file's rows are held in memory while they are checked and saved: 486 MB for a 100,000-row CSV. Very large files need the batched save that task 046 still asks for.

## Limits by design

6. **Slow and costly on the first sight of a layout.** The model writes, runs and fixes a parser. The loop is capped at 3 fix rounds or 12 minutes.
7. **A cache hit still calls the model.** The kept parser is run in the vendor's sandbox, never on your machine. That is the safe choice (see SECURITY.md) and it means the second file of a layout is cheaper, not free.
8. **One model vendor.** Anthropic's API, Files API and code execution tool.
9. **No OCR.** A PDF with no text layer is refused. A page with no text inside a PDF that otherwise has text is flagged and not read; if the document states a count of rows, the shortfall is flagged too (example files 5 and 6).
9a. **A workbook's sheets are its pages.** A value from the second sheet says page 2; the sheet's name is kept with the page and shown in the web screen, but the exports give the number only.
10. **Merged cells and formats in a workbook.** A cell merged down rows gives its value to each row it covers, and says so in a flag. A cell merged across columns gives its value once. A block merged both ways carries its first column down only. A number is given as the sheet shows it only for plain formats (currency sign, thousands separators, fixed decimals, percent); a custom format gives the plain number. A formula's own text is not kept. A formula with no stored result reads as empty and is flagged.
10b. **A column map takes a footer line for a row** when the line fills the key column and one more mapped column (a label and a date under two headings, say). Give the map a `keyPattern` and such lines are passed over and named.
10a. **Old Excel files (`.xls`) are refused, on purpose for now.** The reader on the npm registry has open high-severity advisories with no fix there. See task 036.
10c. **File kinds.** PDF with a text layer, `.xlsx`, `.xlsm`, `.docx`, `.csv`, `.tsv`, `.txt`, `.md`, `.json`. No `.xls`, no `.doc`, no images, no slides.
10e. **Fillable PDFs.** What is typed into form fields is read by each field's own name, which is whatever the form's maker called it (`Text1`, `tag`); a model or a person has to tie that name to a field of the schema. Signature fields and push buttons are not read. Tried on a form made in the test, not on forms from the wild.
10d. **Word files are proven on a hand-built file only.** The reader takes paragraphs and tables from the document's main part. It has not been tried on a file saved by Word itself, which carries more kinds of markup. Headers, footers, footnotes, text boxes and comments are not read (a flag says when the file has some). A Word file has no pages here: it is one page.
11. **One reader, one machine.** Reads run one at a time. The store is one SQLite file. There are no accounts and no access control. The web screen answers on 127.0.0.1 only and has no sign-in.

## Weak spots

12. **Recognising a layout seen before is a simple rule, and it misses.** A kept parser (or a saved column map) is found by the layout's fingerprint: a hash of the template's own words (lines with no digit, and short labels before a colon). When that misses, it is found by the row of headings alone. Measured (`eval/scorecards/fingerprint.md`): on thirty generated layouts and their twins, 30 of 30 pairs are found; on ten harder pairs made afterwards, the fingerprint alone found 4, and with the headings 8. The two still missed are real kinds of file: a table of two columns, and PDF cards where a field is blank throughout. A PDF table has no row of headings code can find, so a PDF whose title changes each month misses. Both sets were written by the person who wrote the rule and have been looked at while changing it, so neither is a fair test any more. A miss costs a full first read. A wrong match is safe (a kept parser goes through the same checks as a new one and is fixed if it fails) but costs a round.
11a. **Two columns of prose can come out side by side.** A PDF that lists its words row by row gives each line as the left column's words and then the right's, the way a table's cells come out. Code cannot tell prose in two columns from a table of two columns. A PDF that lists its words column by column (as layout programs do) is read in order. Headers and footers are not told apart from the page's body.
12a. **A box round a value is near, not exact, and sometimes absent.** A PDF's value is boxed by finding its printed words on its page, on the line of its row's key. The box's sides are worked out from how far along a run of words the value sits, so they are close, not exact. Where the words are printed more than once and the key does not settle which, there is no box. The web screen shows a picture of the page, made on your machine each time it is asked for (about half a second for a simple page here; not measured on heavy ones), with the box laid over it. Scanned pages have no words to place, so no box.
13. **A row's key is compared as plain text, lower-cased.** "BW-1001" and "BW 1001" are two rows. Reader does not guess that they are the same.
14. **The same row twice in one file: the first printed shows.** Reader records the disagreement and does not judge between two sources inside one document. The schema's trust order applies between files, not inside one.
15. **A document with no date of its own takes the day it was read.** That decides which file is "newer". It is flagged on the run.
16. **Field-by-field merge can mix files in one row.** A row can show a price from the newest file and a weight from an older one. Each field names its file (`<field>__file`), but a reader of the plain CSV (`--plain`) does not see that.
16a. **Two files with the same name.** The second is kept as `name (2).ext`, the third as `name (3).ext`, and a flag on the read says so; a value's `__file` gives that name. The same bytes sent again under any name are the same document and keep their first name.
17. **Conversions round to six decimal places** (2.2 lb is stored as 0.997903 kg). The printed text is kept beside it.
18. **Currency is not converted.** A price field lists the units it may be stored in (`usd_per_each`); a price in another currency is stored as none with its raw, and flagged. There is no exchange-rate table, on purpose.
19. **Short documents are never held for review by share alone.** In a document of five pages or fewer, any number of failing pages up to ten is read one at a time. The source pipeline held a two-page document with one odd page; this one does not.
20. **A failed read leaves the file on disk.** The original bytes and the page text of a file whose read failed stay in `.reader/`. No row of it is stored. `reader forget <file> --yes` removes it.
21. **The demo empties its own folder.** `reader demo` deletes `.reader-demo` at its start, and only a folder of that name.
22. **`node:sqlite` is marked experimental on Node 22.** Node prints a warning; the command quiets that one warning. If the API changes in a later Node, the store needs a small change.

## Measured against the quality standard

27a. **Reader holds level 1 of the OpenJetty quality standard with four checks only partly met, and does not hold level 2.** `QUALITY-AUDIT.md` gives the verdict on every check, worst first; `quality/EVIDENCE.md` gives the proof for each pass. The four partly met at level 1: the readings are stored as JSON in a text column, though the rows built from them are typed (B3); every change by a person is logged with who, why, when and the request that asked, but "who" is a name the person typed, with no account behind it (J1); `reader forget` erases for real and is undone only from a backup (K3); the phone width of the web screen was checked by hand, once (M4).
27b. **Two moderate advisories in what is installed.** `uuid`, which comes in through `exceljs`. The advisory is about a function of `uuid` that `exceljs` does not call (it uses version 4 ids only). `npm audit` shows no high or critical advisory, and CI fails if one appears. The fix `npm` offers is a breaking change of `exceljs`.
27c. **The store is the largest part of the code.** `src/store.ts` was 1,373 lines; saving, corrections and forgetting now live in `src/store/`, and it is 733. The function that puts the showing rows together (`projection` in `src/store/save.ts`) is one function of about 240 lines, which is longer than a function should be.

## Licences of what it installs

23. **One package states no licence.** `buffers@0.1.1` comes in through `exceljs` (MIT) by way of `unzipper` and `binary`. Its own `package.json` has no licence field. `npm run licences` lists it as a note. The owner should look at it before publishing; the fix, if one is wanted, is to read spreadsheets with another library.
24. **`jszip` is offered under MIT or GPL-3.0-or-later.** It is used under MIT.

## Before publishing (the owner's steps)

25. **The real-name sweep has not been run.** The people who built this do not hold the list of real names, by rule. Run `sh scripts/name-sweep.sh <your list>` (part D of `MANUAL_TEST.md`). `npm run scan` covers secrets, emails, phone numbers, addresses and words left from the source application; it cannot know a customer's name.
26. **The name "Reader" is a working name.** The package is marked private so that it cannot be published to npm by accident (another package already holds that name there).
27. **`SECURITY.md` names no contact address.** No personal address was written into the repository. Add one before publishing.
