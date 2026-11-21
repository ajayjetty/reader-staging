# Manual test, for the owner

Four parts. Part A needs no key and takes a few minutes. Part B needs your key and spends money at the model vendor. Tick each line as you go; anything that does not match is a bug to write down in `KNOWN_ISSUES.md`.

## Part A: with no key

1. In this folder, run:

   ```bash
   sh setup.sh
   ```

   - [ ] It ends with a table of 24 rows and the line "12 disagreements are on record".
   - [ ] The first line of the demo says "Model: stand-in (no model)".
   - [ ] File 3 prints "Reading 1 page one at a time".
   - [ ] File 4 prints "Running the parser kept for this layout".
   - [ ] Row BW-2003 shows `[Call for quote]` under unit_price, and "not stated" under lead_time.
   - [ ] Row BW-1003 shows a weight of 0.997903 kg.
   - [ ] Row BW-1001 shows a price of 0.19.

2. Open `out/price_list.csv` in a spreadsheet.
   - [ ] Beside `unit_price` there are `unit_price__unit`, `__basis`, `__raw`, `__page`, `__file`.
   - [ ] For BW-1003, `weight__raw` says "2.2 lb" and `weight__file` names the first PDF.

3. The record of disagreements:

   ```bash
   READER_DATA=.reader-demo npm run reader -- conflicts --schema price_list
   ```

   - [ ] BW-1003 has two lines marked "in one file", with 0.42 against 0.39.
   - [ ] BW-1005 has a line that ends "the more trusted kind of source shows (supplier_sheet over survey)".

4. The web screen:

   ```bash
   READER_DATA=.reader-demo npm run serve
   ```

   Open `http://127.0.0.1:4380`.
   - [ ] A yellow note says the stand-in model is reading.
   - [ ] The table shows 24 rows. Clicking a price opens a panel with the words as printed, the file, the page, the page's text with those words marked, and the other readings of that row. It fits a phone-width window.
   - [ ] Drop `examples/files/3-price-survey.pdf` on the box. It says "Finished" and "read before".
   - [ ] Drop any other file of your own. It says, in one sentence, that the stand-in only knows the example files.
   - [ ] Tick "Read sheets and CSVs by a column map". Drop a spreadsheet or CSV of your own. A panel shows its first lines; pick the heading line, tie each field to a heading, and read. Your rows appear, with no key set.
   - [ ] Drop a second file of the same layout. The panel says a saved map is filled in.
   - [ ] Under "To check", click the line about BW-2003's price ("Call for quote"). In the panel, type a price, your name and a reason, and save. The row now shows your price, marked "corrected by a person", and the line leaves the list.
   - [ ] Click another price and press "I checked this value". The cell says "checked by a person".
   - [ ] "Download CSV" gives a file.
   - [ ] Stop it with Ctrl-C.

5. The checks:

   ```bash
   npm test
   ```

   - [ ] Every test passes, 0 fail.

   ```bash
   npm run scan
   ```

   - [ ] Every line begins "ok".

   ```bash
   npm run licences
   ```

   - [ ] One line begins "NOTE" (the package named in `KNOWN_ISSUES.md` item 23). No line begins "LOOK".

## Part B: with your key (this has never been run; expect to find things)

Put your key in `.env` as `ANTHROPIC_API_KEY=...`. Each first read of a layout can take several minutes.

Before spending anything, look at what would be sent (no call is made):

```bash
npm run reader -- read examples/files/1-price-list-brindlewick.pdf --schema price_list --dry-run --show-instruction
```

Add `--log docs/runs` to each read below. It writes a dated record of the read (times, model use, an estimated cost, flags; no content of the file). Those records are the evidence month 1 of the roadmap asks for.

1. One example file, so you know the right answer:

   ```bash
   npm run reader -- read examples/files/1-price-list-brindlewick.pdf --schema price_list --source supplier_price_list
   ```

   - [ ] It finishes and says "11 rows read".
   - [ ] Score it against the answer key (use the run number the read printed in its record, or `npm run reader -- runs`):

     ```bash
     npm run reader -- compare 1 examples/keys/1-price-list-brindlewick.pdf.key.json --schema price_list
     ```

     It should say wrong 0, missed 0, invented 0. Whatever it says, keep the output: it is the first real measurement of this tool.
   - [ ] BW-2003's price is `[Call for quote]`, not a number.
   - [ ] If it fails, copy the whole message into `KNOWN_ISSUES.md` item 1. That is the most useful thing this test can produce.

2. The same layout again:

   ```bash
   npm run reader -- read examples/files/4-price-list-brindlewick-november.pdf --schema price_list --source supplier_price_list
   ```

   - [ ] It says "The parser kept for this layout was used". Note how long it took next to the first.

3. The messy sheet and the survey (files 2 and 3, with `--source supplier_sheet` and `--source survey`).
   - [ ] The survey gives two readings of BW-1003, and the disagreement is on record.

4. A file of your own, with a schema of your own.
   - [ ] Pick five values at random. For each, open the file at the page given and find the printed words. They match.
   - [ ] Find a value the file does not state. It says "not stated".

5. `npm run reader -- runs`
   - [ ] Each read is there with its status and its flags.

6. Look at your usage page at the model vendor and write down what the reads cost. The README gives no figure because none has been measured; yours will be the first.

## Part C: try to break it

- [ ] Read a scanned PDF (a photo of a page). It is refused with a sentence about OCR.
- [ ] Read a `.docx`. It is refused with a sentence naming the kinds it does read.
- [ ] Give `--schema` a JSON file with a mistake in it. The message says what is wrong.
- [ ] Read the same file twice. The row count does not double.

## Part D: before anything is made public

1. The real-name sweep, with your own list (one name per line, kept outside this folder):

   ```bash
   sh scripts/name-sweep.sh /path/to/your/names.txt
   ```

   - [ ] It ends "ok: none of the listed names...".

2. - [ ] Confirm the backup repository is private.
3. - [ ] Decide the name (item 26), add a security contact to `SECURITY.md` (item 27), and decide about the package in item 23.
4. - [ ] Part B has been run and item 1 of `KNOWN_ISSUES.md` rewritten with what happened.

Publishing is your yes. Nothing in this repository publishes itself.
