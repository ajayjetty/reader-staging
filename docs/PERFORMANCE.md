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
