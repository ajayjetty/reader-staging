# Metrics: the file reader toolkit

Every measured result, with its date, the data used, the rule written before the run, and pass or fail. Failures stay listed. No figure without a run behind it.

## Clean-install test

### Pass rule (written 2026-12-07, committed before the run)

Commit under test: the head of `build/b19-reader-kit` at the time of the run.

A developer's install, offline, in a fresh folder:

1. `git clone` of this branch from the local repository into a new empty temporary folder. No network.
2. `npm ci --offline --no-audit --no-fund` in that folder: installs exactly what `package-lock.json` names, from the npm cache only. Pass: exit code 0.
3. Each of the three examples, run as `docs/TOOLKIT.md` says (`npx tsx examples/toolkit/<n>.ts`), with `ANTHROPIC_API_KEY` empty and `READER_OFFLINE=1`, through `run-heavy.sh`. Pass for each: exit code 0 and the lines `test/toolkit.test.ts` expects:
   - `1-read-a-sheet.ts`: starts `saved Finished 2-stock-export-quorrin.xlsx: 8 rows read, 8 kept`, and prints `QH-0101 0.021 usd_per_each printed "0.021" cell D<n>`.
   - `2-your-own-schema.ts`: prints `[ 'M-1', '2026-12-01', null, 'n/a' ]` and a line starting `meter,meter__unit,meter__basis,meter__raw,meter__page`.
   - `3-your-own-model.ts`: prints `saved null twelve` and `price "twelve" is not a number; stored as none with its raw "twelve"`.

The test passes only if steps 2 and 3 all pass.

## Free test suite

### Pass rule (written 2026-12-07, before the run)

`npm test` (one worker, no network, no key) in this worktree, through `run-heavy.sh`. Pass: every test passes, 0 fail. The pass, fail and skip counts are recorded as printed. A failure caused only by `ROADMAP.md` or `TASKS.md` having moved to the private plan is listed here and sent to Reader's lane.

## Results

Not run yet.
