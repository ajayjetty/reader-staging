# Speed and memory, as measured

Only measured figures are on this page. Each says what was read, how, and on what. They are one machine's numbers (a laptop, macOS, Node 22.20), taken once each with other work running, so read them as the size of the thing, not as a benchmark.

No figure here involves a model. Time and cost with a real model have not been measured, because no real-model read has been run yet.

## A large CSV by column map (2026-11-21)

A made-up CSV: six columns, one row per part. Read with `reader read --map`, into an empty store. Time is the whole command; memory is the most the process held at once.

| Rows | Time | Peak memory |
|---|---|---|
| 20,000 | 1.0 s | 214 MB |
| 100,000 | 4.3 s | 486 MB |

**What this shows.** Time grows in step with the rows. Memory grows with the file too: about 3.4 MB for each further thousand rows on this file. Reader holds a whole file's rows in memory while it checks and saves them. It is **not** bounded.

**What was not measured.** 200,000 rows was not run: by the figures above it would hold about 830 MB, more than this machine's rules for background work allow. A workbook (`.xlsx`) of that size was not run either; it is expected to be heavier, because the workbook is opened whole before any row is read.

**What was fixed on the way.** The first measurement of 20,000 rows took 17 seconds. The save looked through the whole table once for every row, because the table had no index on the row's key. With the index it takes 1.0 second.

## What would make it bounded

Reading, checking and saving a file in batches, so that only one batch is in memory at a time. That means the reader hands rows over as a stream, and the save is still one transaction per document. It is task 046 in `TASKS.md`, still open.

## A thousand files, fifty layouts (2026-11-29)

`npx tsx eval/make/soak.mts 1000`: made-up price lists, 20 rows each, read through the queue by column map, no model. macOS, Apple M5, 17 GB, Node 22.20, at `nice -n 19` on a machine doing other work. One run each.

| | Files read | Failed | Rows stored | Wrong prices | Time | Last 100 files | Peak memory |
|---|---|---|---|---|---|---|---|
| Before | 1,000 | 0 | 20,000 of 20,000 | 0 | 7.9 s | 1.3 s (first 100: 0.4 s) | 139 MB |
| After | 1,000 | 0 | 20,000 of 20,000 | 0 | 3.9 s | 0.5 s (first 100: 0.3 s) | 142 MB |

The run found that each file was slower than the one before it, because lookups made once per file searched whole tables. "After" is with indexes for them.

What this does not show: files disagree on no row here, so conflicts were not exercised at this size; no model was called; nothing ran for hours.
