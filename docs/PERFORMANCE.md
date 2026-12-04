# Speed and memory, as measured

Only measured figures are on this page. Each says what was read, how, and on what. They are one machine's numbers (a laptop, macOS, Node 22.20), taken once each with other work running, so read them as the size of the thing, not as a benchmark.

Every figure but those in the next section is with no model.

## With the real model (2026-12-04)

The 49 made-up documents the retest read, one at a time, on `claude-opus-5-5`, each a layout read for the first time. Worked out from the recorded answers in `eval/recordings/`. Time is the model call; cost is an estimate at the prices listed on 2026-11-03.

| | Median | 9 in 10 were within | Most |
|---|---|---|---|
| Time for one document | 55 s | 87 s | 170 s |
| Cost for one document | $0.18 | $0.28 | $0.35 |

One document (trap-10) made two calls, and the first ended before it reported its use, so its cost is short. These documents are short; a long one was not measured.

## A large CSV by column map (2026-12-04)

`npx tsx eval/make/large.mts <rows>`: a made-up CSV of six columns, read into an empty store. Time is the read; memory is the most the process held, about 110 MB of which is there before the read. macOS, Node 22.20, `nice -n 10`, one run each, with other work on the machine.

| Rows | Before: time | Before: peak memory | Now: time | Now: peak memory |
|---|---|---|---|---|
| 20,000 | 1.0 s | 202 MB | 1.0 s | 163 MB |
| 100,000 | 5.3 s | 525 MB | 4.5 s | 243 MB |
| 200,000 | not run | not run | 8.6 s | 298 MB |

"Before" held every row while it was checked and saved. Now a column-map read takes one row at a time and the save is still one transaction per file. 60,000 rows fit in an 80 MB heap, where the old reader ran out of memory; a test holds that.

**What is still held:** the file's text, and one key for each row. So memory still grows with the file, more slowly. **Not bounded yet:** a workbook (`.xlsx`) is opened whole before any row is read; its figures are in the next section. A read by a model still holds its rows.

## A large workbook by column map (2026-12-04)

`npx tsx eval/make/large.mts <rows> "" xlsx`: the same rows in one sheet of an `.xlsx`. Same machine, one run each. A workbook is opened whole, by exceljs, before any row is read.

| Rows | Time | Peak memory |
|---|---|---|
| 20,000 | 1.4 s | 253 MB |
| 50,000 | 2.7 s | 404 MB |
| 100,000 | 5.3 s | 717 MB |
| 200,000 | 10.8 s | 1,087 MB |

**Left as it is, on purpose.** The library's row-at-a-time reader needs a package that states no licence, and a reader of our own would have to get merges, formulas and number formats right again. If a file is too large, save the sheet as CSV.

## A thousand files, fifty layouts (2026-11-29)

`npx tsx eval/make/soak.mts 1000`: made-up price lists, 20 rows each, read through the queue by column map, no model. macOS, Apple M5, 17 GB, Node 22.20, at `nice -n 19` on a machine doing other work. One run each.

| | Files read | Failed | Rows stored | Wrong prices | Time | Last 100 files | Peak memory |
|---|---|---|---|---|---|---|---|
| Before | 1,000 | 0 | 20,000 of 20,000 | 0 | 7.9 s | 1.3 s (first 100: 0.4 s) | 139 MB |
| After | 1,000 | 0 | 20,000 of 20,000 | 0 | 3.9 s | 0.5 s (first 100: 0.3 s) | 142 MB |

The run found that each file was slower than the one before it, because lookups made once per file searched whole tables. "After" is with indexes for them.

What this does not show: files disagree on no row here, so conflicts were not exercised at this size; no model was called; nothing ran for hours.
