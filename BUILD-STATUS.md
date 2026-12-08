# Data cleaner (BUILD-STATUS)

Branch `build/b13-data-cleaner`, cut from Reader `work/next` at `cec9c2f` on 2026-12-05.
Worktree: `~/Desktop/Claude Projects/OpenJetty-work/builds/b13-data-cleaner`. Repo: Reader (private).

## What it does
`reader clean <sheet or CSV>` turns a messy spreadsheet into clean typed columns and writes two files:
`<name>.clean.csv` (the cleaned table) and `<name>.changes.csv` (one line per change: row, column, before, after, why).

It changes form only: spaces, thousands separators, a currency or percent sign moved into the column's unit,
dates written as YYYY-MM-DD, blank marks taken as empty, a title above the headings and empty rows left out.
It never interprets words ("Yes", "n/a", "TBD" stay as written). A cell or column it cannot settle, such as a
word among figures or a slash date whose day and month order is unknown, is left as written and named in the notes.
A text cell starting with `=`, `+`, `-` or `@` is written with a leading apostrophe so a spreadsheet does not run it
as a formula; that change is on the report too, and the report uses the same guard.

Reads .xlsx, .xlsm (first sheet, or `--sheet`), .csv, .tsv, .txt. Not .xls. Code: `src/clean.ts`, `src/cleanFile.ts`, `src/cli.ts`.

## Where it stands (2026-12-08)
| Item | State |
|---|---|
| Built | Yes |
| Real-data proof (free, no model) | **Pass on all three public files** (METRICS.md, Proof 1): UK payment practices CSV (117,177 rows), UCI Online Retail II xlsx (525,461 rows), UCI credit card .xls (refused as designed). The file A pass came in the one fix round, after file A had been opened. |
| Faults found by the proof and fixed | (1) sheets of 100k+ rows crashed (call stack overflow); (2) the formula guard apostrophe was not on the change report |
| Unit tests | 4 in `test/clean.test.ts`. The 4th (200,000 rows, regression for fault 1) is written but not run yet: memory was over the limit on 2026-12-08. The first 3 were last run before the fixes. |
| Hand test by Ajay | Not done |
| Paid (real-model) test | None needed: the cleaner makes no model call |
| Open or closed | Open |

What the proof also measured: on both readable files the cleaner typed the same number of columns as a plain
parse (21 and 4). It loses nothing and changes no meaning, but on these files it does not type more columns than the
baseline.

## Tests
- Run: `run-heavy.sh b13-test nice -n 15 node_modules/.bin/tsx --test test/clean.test.ts`, one job at a time.
- Proof check: `eval/cleaner-proof/check.ts <source> <out folder> <cli stdout> <proof folder>`.

## Next
1. When the Mac is under its limit: run the 4 unit tests and the typecheck; record the result here.
2. Hand test by Ajay: `reader clean` on any messy sheet of his, then read the `.changes.csv`.

## Only Ajay decides
- Whether the cleaner should read old `.xls` files.
- Downloading any new public spreadsheet; making anything public.
