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

### 2026-12-07, commit `8adceb0`, Node 22.20.0, macOS, offline, no key

| Run | Rule | Measured | Result |
|---|---|---|---|
| Clean install: `npm ci --offline` in a fresh clone | exit 0 | exit 0; 408 packages from the npm cache; 2 seconds | PASS |
| Example 1, a sheet with no model | exit 0 and the expected lines | exit 0; `saved Finished 2-stock-export-quorrin.xlsx: 8 rows read, 8 kept`; `QH-0101 0.021 usd_per_each printed "0.021" cell D6`; 1 second | PASS |
| Example 2, your own schema | exit 0 and the expected lines | exit 0; `[ 'M-1', '2026-12-01', null, 'n/a' ]`; the CSV header starting `meter,meter__unit,...`; under 1 second | PASS |
| Example 3, your own model | exit 0 and the expected lines | exit 0; `saved null twelve`; `price "twelve" is not a number; stored as none with its raw "twelve"`; under 1 second | PASS |
| Clean-install test as a whole | steps 2 and 3 all pass | all pass | **PASS** |
| Free suite, first try, in the worktree | 0 fail | 158 tests, 141 pass, 17 fail. Invalid run: the worktree had no installed packages, so the tests loaded `tsx` from another project's folder. Not a fault in the toolkit; kept here because failures stay listed | FAIL (setup) |
| Free suite, in the clean-install folder (same commit, packages from the lock file) | 0 fail | 174 tests, 174 pass, 0 fail, 0 skipped, 0 cancelled; 24 seconds | **PASS** |

No failure came from `ROADMAP.md` or `TASKS.md` having moved to the private plan; nothing goes to Reader's lane from this run.

Seen in passing, not part of the rule: every example prints Node's `ExperimentalWarning: SQLite is an experimental feature` on stderr. The test script hides it with `--disable-warning=ExperimentalWarning`; a developer running `npx tsx` as `docs/TOOLKIT.md` says sees it.
