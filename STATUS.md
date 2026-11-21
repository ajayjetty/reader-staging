# Status

Updated 2026-11-21. This file is kept current after every finished task, so that anyone (a person, another account, another AI) can continue from this repository alone.

## What Reader is

Messy files into typed rows. You define the rows (a schema); you drop in PDFs and spreadsheets; you get typed rows, each value with its unit, basis, the words as printed, the page and the file. A missing value is "Not stated", never guessed. Library, command and local web screen. MIT. Private staging repo; nothing is published.

## How to run it

```bash
sh setup.sh
```

Installs, makes `.env`, runs the demo with no key (Node 22.13 or newer). Then `npm test`, `npm run check`, `npm run scan`, `npm run licences`, `npm run serve`. With a key in `.env` (`ANTHROPIC_API_KEY=`) the real model reads; without one, a stand-in reads the example files only.

## Done and proven (by tests in this repo, run with no key)

- The pipeline against a user schema: page text, layout fingerprint, parser cache per layout and schema, the fix loop's cap, the checked hand-back, the per-page fallback, hold for review and release, one-transaction save.
- Field-by-field trust order across files, with every disagreement recorded (inside one file and across files).
- Local store (SQLite through `node:sqlite`, original files on disk). Outputs: table, CSV, JSON.
- Nine made-up example files: PDF table (two of one template), messy sheet, multi-source survey with a conflict, a scan, a half-scanned PDF, merged headings, a same-day CSV that disagrees, an old `.xls`.
- Web screen on 127.0.0.1: drop files, see rows, click a value to see its words marked on the page text and the row's other readings. Checked at desktop and phone width in a browser.
- `setup.sh` from a fresh clone. Secret scan clean. Licence check clean but for one noted package.
- `TASKS.md` 001 to 005: a dry run that shows what would be sent with no call; the model's reported token use on every run; a cost estimate from a dated, sourced price table (called an estimate everywhere); `reader runs --detail`; a dated run record with no file content (`--log`).
- `TASKS.md` 006, 007, 015: a spending cap per read; `reader doctor`; every model error said in one plain sentence.
- `TASKS.md` 013, 014: a scorer (right, kept raw, wrong, missed, invented), answer keys for the nine example files written from the same data the files are drawn from, and `reader compare <run> <key.json>`. The stand-in scores full marks on all nine.
- 40 tests pass.

## Not proven

- **The real-model path has never been run** (`src/model/anthropic.ts` type-checks only). No key is on file for this project. `MANUAL_TEST.md` part B is the first live run.
- Starter schemas `invoice_lines` and `equipment_readings` have never been read against.
- Run on macOS only. No speed or cost figures.
- The real-name sweep is the owner's (`scripts/name-sweep.sh`).

See `KNOWN_ISSUES.md` for the full list.

## Plan

- `docs/STATE-OF-THE-ART.md`: what the best paid and open tools do, sourced, with the gap list against Reader.
- `ROADMAP.md`: twelve months, December 2026 to November 2027. Targets.
- `TASKS.md`: 200 numbered tasks with proofs. Tick a box only when its proof is in the repository.

## In progress

Building down `TASKS.md` from task 001. Tasks marked "needs a key" wait until a model key is on file for this project; skip them, do the next one that needs none, and say so here.

## Next task

Month 1 has no task left that can be done without a key: 008 to 012 need a live key (none is on file for this project; another project's key must not be used), and 016 and 017 are written from those live runs. So the work moves to month 2, in order, skipping what needs a key: 018 (write `docs/EVAL.md`), 019 (golden-set folder format), 020 (generator library), then 021 to 024, 025 (recorded-model mode), 027 onward. When a key is put in `.env`, do 008 first.

## Rules for whoever continues

Private repo only; publishing is the owner's yes. Made-up data only; no real names, addresses, phones or documents. No em dashes. No invented numbers: unmeasured means no figure. One job at a time on the laptop, `nice -n 10`, at most 2 test workers. Update this file, commit and push after every finished task.
