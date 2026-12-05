# Build 13: Data cleaner (BUILD-STATUS)

Branch `build/b13-data-cleaner`, cut from Reader `work/next` at `cec9c2f` on 2026-12-05.
Worktree: `~/Desktop/Claude Projects/OpenJetty-work/builds/b13-data-cleaner`. Repo: Reader (private).

## What it does
`reader clean <sheet or CSV>` turns a messy spreadsheet into clean typed columns and writes two files:
`<name>.clean.csv` (the cleaned table) and `<name>.changes.csv` (one line per change: row, column, before, after, why).

It changes form only: spaces, thousands separators, a currency or percent sign moved into the column's unit,
dates written as YYYY-MM-DD, blank marks taken as empty, a title above the headings and empty rows left out.
It never interprets words ("Yes", "n/a", "TBD" stay as written). A cell or column it cannot settle, such as a
word among figures or a slash date whose day and month order is unknown, is left as written and named in the notes.

Reads .xlsx, .xlsm (first sheet, or `--sheet`), .csv, .tsv, .txt. Code: `src/clean.ts`, `src/cleanFile.ts`.

## Where it stands
| Item | State |
|---|---|
| Built | Yes, in Reader `work/next` (CHANGELOG entry, STATUS.md item 13) |
| Free tests | 3 tests in `test/clean.test.ts`, on made-up sheets only. Not re-run on this branch yet. |
| Real-data test | Not done |
| Hand test by Ajay | Not done |
| Paid (real-model) test | None needed: the cleaner makes no model call |
| Open or closed | Open |

## Tests
- Run: `npx tsx --test test/clean.test.ts` through `run-heavy.sh`, one job at a time.
- Current count: 3 tests in the file. Last result on this branch: not run (Mac was over its memory limit on 2026-12-05).

## Metrics
None yet. No figure is recorded until a run is behind it. Real-data results will go in METRICS.md with date, data,
baseline, the pass rule written before the run, and pass or fail. Failures stay listed.

## Next
1. Write the pass rule for the real-data proof first, in METRICS.md, before any run.
2. Pick messy public spreadsheets already on disk (no downloads without Ajay's yes).
3. Run the cleaner on them through `run-heavy.sh`; check every change line by hand against the source cell.
4. Record pass or fail per sheet; fix only faults that change a value's meaning or lose a cell.

## Publish files
README.md, CHANGELOG.md and STATUS.md are Reader's own and already describe the cleaner. METRICS.md for this
build starts with the real-data proof. Nothing is public.

## Only Ajay decides
- Downloading any new public spreadsheet for the proof.
- Making anything public.
