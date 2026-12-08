# Build 19: the file reader toolkit

Updated 2026-12-05. Branch `build/b19-reader-kit`, cut from Reader's `work/next` at `cec9c2f`. Private repo `ajayjetty/reader-staging`. Nothing is public and nothing is on npm.

## What it does

Reader as a library developers build on: messy files (sheets, CSVs, text tables, PDFs) in, typed rows out, each value with its unit, basis, printed words, page and file. TypeScript run as it is (no build step), Node 22.13 or newer. Sheets, CSVs and text tables read with no model and no key through a column map; PDFs and other files need a key or the developer's own model.

## Where it stands

| Part | State |
|---|---|
| Built | Yes, in Reader before this branch: `src/index.ts` is the whole public surface; `docs/TOOLKIT.md` describes it; three examples in `examples/toolkit/` (a sheet with no model, your own schema, your own model) |
| AI or real-data test | None for the toolkit itself. The examples run with no key and make no call |
| Automated tests | `test/toolkit.test.ts` runs all three examples. Whole suite: `npm test` (one worker): 174 of 174 pass on 2026-12-07, commit `8adceb0`, in a fresh offline install (METRICS.md) |
| Clean install | PASS on 2026-12-07: fresh clone, `npm ci --offline`, all three examples give the expected output with no key and no network (METRICS.md) |
| Hand test | Not done |
| Open or closed | Open |

## What is next (free, no key)

1. Developer docs: install, the surface in `src/index.ts`, what code can rely on, errors and limits.
2. More examples where a developer would need one.
3. Decide with the controller whether the examples should hide Node's SQLite ExperimentalWarning that a developer sees today (a change to the examples or docs; not made yet).
4. The publish-standard files (README, METRICS, STATUS, TESTS, CHANGELOG) brought current for the toolkit in the same commits.

## How to run the tests

```bash
"$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh" b19-tests nice -n 10 npm test
```

## Only Ajay decides

- Publishing the toolkit (npm or a public repo).
- Any paid real-model read through a developer's own model or key.
- Merging this branch back into Reader's `work/next` (done by Reader's lane).
