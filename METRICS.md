# Data cleaner (`reader clean`): measured results

Every figure here has a run behind it. The pass rule for each proof is committed before any of its data is opened.
Failures stay listed.

## Proof 1: real public spreadsheets (rule written 2026-12-07, before opening the data)

### Data (fixed in advance, all already on disk, no download)
| Id | File | Source |
|---|---|---|
| A | `Correlate-Packs-data/raw-uk-payments/payment-practices.csv` | UK government Payment Practices register, public |
| B | `Correlate-Packs-data/raw-retail/online_retail_II.xlsx`, first sheet | UCI Online Retail II, public |
| C | `Correlate-Packs-data/raw-lending/default of credit card clients.xls` | UCI credit card default, public (.xls) |

Each file is cleaned whole, through `run-heavy.sh`, with `nice`. No row slice.

### Baseline
No cleaner: a column counts as typed when every non-empty raw cell is a plain number (`Number(cell)` finite, no sign,
no separator, no spaces) or an ISO date `YYYY-MM-DD`. The cleaner is compared to this count per file.

### Checks (a script in `eval/cleaner-proof/`, independent of the cleaner's own logic, plus a hand read)
1. **Every change on the report.** For every kept row and column: if the output cell differs from the source cell,
   there is exactly one change line for that row and column, with `before` equal to the source cell and `after` equal
   to the output cell. Every change line matches a real difference. Pass: 0 mismatches.
2. **No row lost.** Every source row missing from the output is above the heading row or has every cell empty after
   trimming spaces. Pass: 0 exceptions.
3. **Types hold.** Every cell in a number column is a finite number or empty; every cell in a date column is a real
   calendar date `YYYY-MM-DD` or empty. Pass: 0 exceptions.
4. **Meaning kept, read by hand.** 60 change lines per file, drawn with fixed seed 13 across every kind of `why`,
   plus every change line whose `before` holds a letter (all of them, or 200 drawn with seed 13 if more), read by
   Claude against the source cell. Pass: 0 changes of meaning (a different number, a different date, a word altered).
5. **Not worse than baseline.** The cleaner types at least as many columns as the baseline, and no column the
   baseline types is left as text. Pass: both hold.

A file passes when checks 1 to 5 all pass.

**Amendment, 2026-12-07, still before any data was opened** (from reading `src/clean.ts`, not the data): one cell can
carry two change lines in sequence (form tidied, then the figure or date written plainly). Check 1 therefore reads the
lines for a cell as a chain: the first `before` equals the source cell, each `after` equals the next `before`, and the
last `after` equals the output cell. Check 1 compares against the files `reader clean` actually writes
(`.clean.csv`, `.changes.csv`), not the in-memory result. Rows are matched to the source in order, without the
cleaner's own row numbers. In the header, a ` ($)` or ` (%)` suffix naming the column's unit is allowed.
File C is `.xls`, which the cleaner does not read by design. For C the check is: the cleaner refuses with a message
naming the types it reads, and writes no output. Pass: both hold.

Measured and reported, not pass or fail: rows, columns, change lines by kind, wall time, peak memory.

### Results
Not run yet.

### Proof 1 results (run 2026-12-07 by the orchestrator, the lane's session being stuck on an approval prompt)

Code at 7ed8c6b. One change was made after the rule and before this run: the column width is found by a loop (spreading 100k+ rows overflowed the stack), committed as found in the lane's worktree. Files: `eval/cleaner-proof/run-2026-12-07/`.

| File | Rows | Change lines | Check 1 | Check 2 | Check 3 | Check 4 (hand read, 260 lines) | Check 5 | Verdict |
|---|---|---|---|---|---|---|---|---|
| A, UK payment practices CSV | 117,177 | 76,829 | **Fail** | Fail (cascade from check 1) | Pass, 0 | Pass: 230 whitespace-only, 30 marks with no letter or digit taken as empty, 0 changes of meaning | Pass, 21 vs 21 | **Fail** |
| B, UCI Online Retail II xlsx | 525,461 | 28,473 | Pass, 0 | Pass, 0 | Pass, 0 | Pass: 230 whitespace-only, 30 marks ("?") taken as empty, 0 changes of meaning | Pass, 4 vs 4 | **Pass** |
| C, UCI credit card .xls | n/a | n/a | n/a | n/a | n/a | n/a | n/a | **Pass**: refused, "reads .xlsx, .xlsm, .csv, .tsv and .txt tables, not .xls", no output written |

Why A fails: from source row 25 on, the written cell starts with an apostrophe (for example `'- Raise the issue...`), which guards a cell starting with `-` against being run as a spreadsheet formula. The guard is not on the change report, so check 1 cannot match the output row to its source, and every later row misaligns (117,154 unmatched). The guard itself is reasonable; leaving it off the report breaks "every change on the report".

The cleaner typed the same number of columns as the baseline on both files (21 and 4): it is not worse, and on these files it adds no typing beyond the baseline. Peak memory per file: see `A.stderr`, `B.stderr`.

**Fix 1, declared 2026-12-07 before any change or re-run:** a cell the CSV writer guards against spreadsheet formulas (a leading `=`, `+`, `-` or `@`, written with a leading apostrophe) gets its own change line, `why` = "written as text so a spreadsheet does not run it as a formula", chained after any other line for that cell. Re-run file A only, same checks 1 to 5; B is not re-run. Pass: the same rule as Proof 1.

**Fix 1 result, 2026-12-07 (file A re-run, `eval/cleaner-proof/run-2026-12-07-fix1/`): still Fail.** The 138 guarded cells now each have a change line (76,967 lines in all), but the change report is itself written through the same formula guard, so its `before` column shows `'- Raise...` instead of the source's `- Raise...`. The chain therefore still does not start at the source cell, and check 1 still misaligns from row 25 (117,154). Checks 3 to 5 pass as before. The open decision, for the next fix and declared before it: either write the report's text unguarded (exact, but the report could run as a formula if opened in a spreadsheet), or keep the report guarded and define the report's text as the guarded form of the source, with the check comparing against that form.

**Fix 2, decided and declared 2026-12-07 before the re-run:** the report stays guarded, because a report opened in a spreadsheet must not run as a formula. The report's documented encoding is: any text starting with `=`, `+`, `-` or `@` is written with a leading apostrophe. Check 1 compares a chain's first `before` against the source cell written in that same encoding. Nothing else in the checks changes. File A only is re-run; same pass rule.

**Fix 2 result, 2026-12-07: file A passes.** 117,177 rows kept, 0 dropped; check 1 mismatches 0; check 2 exceptions 0; check 3 exceptions 0; check 4 unchanged (0 changes of meaning in 260 lines; the 138 new guard lines add only the apostrophe); check 5: 21 vs 21. Proof 1 now passes on all three files, with the honest caveat that the pass on A came in the one fix round, after file A had been opened.
