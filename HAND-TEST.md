# Hand test

Five cases, about 15 minutes, no key and no cost. Run them in order, in one terminal, from a fresh clone. Every file is made up. Each case says exactly what you should see; anything else is a failure worth reporting (see `CONTRIBUTING.md`).

Every expected result below was produced by running these exact steps from a clean clone on 2026-11-27 (macOS, Node 22.20).

## Before you start (1 minute)

You need Node 22.13 or newer and git.

```bash
git clone <this repository> reader-hand-test
```

```bash
cd reader-hand-test
```

## Case 1. The demo, from nothing (3 minutes)

```bash
sh setup.sh
```

**Expected:**

- It ends with no error.
- Four lines that start with `✓ Finished`. The last one reads `✓ Finished 4-price-list-brindlewick-november.pdf: 8 rows read, 8 kept; rows_price_list now holds 24 rows.` and goes on to say how many values disagree.
- A line `THE TABLE (24 rows, one per sku; ...`, then the table. In it, the row `QH-0104 Anchor bolt M12 x 110` shows `[TBD]` as its price: the file printed "TBD", and Reader kept the words instead of guessing a number.
- A line `12 disagreements are on record (reader conflicts --schema price_list).`
- The last line starts with `Next: 'READER_DATA=.reader-demo npm run serve'`.

## Case 2. Where a value came from, on the web screen (4 minutes)

```bash
READER_DATA=.reader-demo npm run serve
```

Open `http://127.0.0.1:4380` in a browser. Scroll to the rows. In the row `BW-1003`, click its price, `0.42`.

**Expected:** a panel titled `unit_price of BW-1003` that shows:

| | |
|---|---|
| Stored value | `0.42 usd_per_each` |
| Basis | `list` |
| Words as printed | `$0.42` |
| File | `3-price-survey.pdf` |
| Page | `1` |

Below it, a picture of page 1 of the survey with `$0.42` boxed, on the line `Source: Brindlewick Supply`. Then make the browser window narrow, like a phone: the page should fit with nothing cut off at the side.

Stop the screen with Ctrl-C.

## Case 3. A messy sheet read with no model at all (2 minutes)

```bash
READER_DATA=.hand-test npm run reader -- read examples/files/2-stock-export-quorrin.xlsx --schema price_list --map examples/maps/2-stock-export-quorrin.map.json
```

**Expected:**

- The steps `Reading the file's text`, then `Reading by the column map (no model)`, then `Saving 8 rows`.
- `✓ Finished 2-stock-export-quorrin.xlsx: 8 rows read, 8 kept; rows_price_list now holds 8 rows.`
- No line says `model use`. Nothing was sent anywhere.

## Case 4. A person corrects a value, then takes it back (3 minutes)

```bash
READER_DATA=.hand-test npm run reader -- correct --schema price_list --key QH-0104 --field unit_price --value 3.25 --unit usd_per_each --who Sam --why "quoted by phone"
```

**Expected:** `Corrected (number 1): unit_price of QH-0104 now shows 3.25. Every file's own reading is kept. To take it back: reader undo 1 --schema price_list`

```bash
READER_DATA=.hand-test npm run reader -- corrections --schema price_list
```

**Expected:** one line that starts `#1`, then today's date, and goes on `Sam corrected qh-0104 unit_price: [TBD] to 3.25 usd_per_each ("quoted by phone")`.

```bash
READER_DATA=.hand-test npm run reader -- undo 1 --schema price_list --who Sam
```

**Expected:** `Correction 1 is undone; the row shows what the files say again.`

```bash
READER_DATA=.hand-test npm run reader -- rows --schema price_list
```

**Expected:** the row `QH-0104` shows `[TBD]` again as its price.

## Case 5. Files it must refuse, in one sentence each (2 minutes)

```bash
READER_DATA=.hand-test npm run reader -- read examples/files/5-scanned-price-list.pdf --schema price_list
```

**Expected:** `✗ 5-scanned-price-list.pdf was not read: it has no text layer (a scan), and this tool has no OCR of its own. Run it through an OCR tool first. Nothing of it was stored.`

```bash
READER_DATA=.hand-test npm run reader -- read examples/files/9-old-excel.xls --schema price_list
```

**Expected:** `✗ 9-old-excel.xls was not read: "9-old-excel.xls" is an older Excel file (.xls), which is not read. Open it and save it as .xlsx or .csv. Nothing of it was stored.`

## When you are done

The whole test leaves only the clone. Delete that folder to undo all of it. Nothing was sent to any service.
