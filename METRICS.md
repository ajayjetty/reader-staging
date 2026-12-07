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
