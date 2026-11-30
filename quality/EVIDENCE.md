# Quality evidence

One entry per check of `QUALITY.md` (the OpenJetty standard) that Reader claims to pass or partly pass. Each has the check's id, the date, the commit it was run at, the command, and the output or a CI link. A check with no entry here is not claimed. `QUALITY-AUDIT.md` has the verdict on every check, the failing ones too.

All commands were run on 2026-11-21 at commit `e4e748f` unless an entry says otherwise, on macOS with Node 22.20, and by CI on Linux (`node:22`). CI runs `npm run ci`, which is: type check, linter, format check, the four rule checks, the tests, and the check that every ticked task has its proof.

**Since 2026-11-30 there is no hosted CI, by the owner's rule.** Where an entry below says "runs in CI", read `sh scripts/local-check.sh`, which runs the same checks from a clean clone on this machine.

## Level 1

### A2. Module boundaries are enforced by a check

```
$ node scripts/check-boundaries.mjs
Boundaries hold: 8 rules over 51 code files and 19 test files.
```

The eight rules are in the script (the count is of the commit after the store was split). Reader has no industry modules; its boundaries are: the vendor's client only under `src/model/`; `node:sqlite` only in `src/store.ts`, SQL only there and in its parts under `src/store/`, which nothing else imports; the environment only in `src/settings.ts`; the core does not import a reader or the web screen; a test never writes to the database. Runs in CI.

### A4. No regex or word matching decides meaning

```
$ node scripts/check-no-word-decisions.mjs
No word decisions: 185 places in src/ read text by pattern; each is on the reviewed list. 111 format, 18 own-text, 21 membership, 9 users-words, 26 stand-in.
```

The list is `quality/word-decisions.json`: each place, its kind, and a reason written after reading it. A place not listed fails; a stale entry fails. Runs in CI. Two things a reader should know, both stated on the list: the 26 "stand-in" places are the pretend model, which reads the made-up example files by pattern and is never used when a key is on file; the 9 "users-words" places compare a file with words the user wrote in a schema or a column map. Found and fixed by this check: a locked PDF was recognised by the word "password" in an error message; it is now recognised by the library's error name.

### A5. A replaced path is gone

```
$ git grep -c -i -E "fallbackModel|FALLBACK_MODEL|web/page" -- src test
(prints nothing: 0 hits)
```

The two paths replaced so far: the quiet fall back to a second model (removed in `1b38d0c`) and the web page built inside a TypeScript string (`src/web/page.ts`, replaced by real files in `989af71`).

### A6. One way to do each thing

Same command and output as A2: one place calls the model vendor, one file writes SQL, one file reads settings.

### B1. Strict type check

```
$ npx tsc --noEmit; echo $?
0
$ grep -n '"strict"' tsconfig.json
6:    "strict": true,
```

Also on: `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`.

### B3. Every stored value has a real type

`test/quality.test.ts`, "every stored value has a real type": a rows table's columns are `REAL` for a number, `INTEGER` for an integer or a yes/no, with typed `__unit`, `__basis`, `__raw`, `__page`, `__cell`, `__file`, `__by` columns beside each; `typeof()` in SQLite confirms what is held; every other table must be on a list of eleven system tables or the test fails. Partly passed: see the audit for what is still JSON.

### B5. Nothing fails quietly

```
$ git grep -n -E 'catch *\(?[a-z_]*\)? *\{ *\}' -- src scripts eval
(prints nothing)
$ node scripts/check-reviewed.mjs
Reviewed: 33 catches and 15 deletes in src/, each listed with what it does. 3 deletes: temporary; 18 catches: says; 4 catches: returns-failure; 4 catches: quiet; 7 catches: rethrows; 1 deletes: vendor; 5 deletes: derived; 5 deletes: erase; 1 deletes: not-data.
```

The list is `quality/reviewed.json`. The four "quiet" catches each carry the reason nothing the user asked for is lost. Found and fixed while making the list: a text file that is not UTF-8 was read as Windows-1252 without a word (now a note on the read); a model message cut off at its size limit was taken as whole (now never: `test/quality.test.ts`, "a model message that did not end whole").

### C2. The suite is green on the default branch

CI link above. Locally at `e4e748f`: `npm test` gives 106 pass, 0 fail.

### H2. Secrets come from the environment only

```
$ git ls-files | grep -E '(^|/)\.env($|\.)'
.env.example
$ grep -vE '^\s*#|^\s*$' .env.example
ANTHROPIC_API_KEY=
```

One file named `.env*` is tracked, the example, and it holds a name with no value.

### I3. One lockfile, committed, and installs use it

```
$ git ls-files | grep -c -E '^(package-lock.json|pnpm-lock.yaml|yarn.lock)$'
1
```

CI installs with `npm ci`, which fails if the lock file and `package.json` disagree.

### J1. Changes to a record are logged

`test/corrections.test.ts`, "tasks 069 and 070" and "task 079": a correction is a row in `corrections` with the value that was showing, the new value, who, why and when; undoing it marks it and keeps it. `test/upgrade.test.ts`, "a file read again does not wipe what it gave before": a re-read keeps the earlier readings, marked with when they were superseded, each tied to the run that made it. Partly passed: see the audit.

### J2. Every model call is recorded with size, time and cost

```
$ reader runs
#1 saved 2-stock-export-quorrin.xlsx [price_list] 8 stored, 4 flags
    0.3 s; no model call was made
```

With a model the second line reads tokens in and out, calls, and an estimated cost in US dollars with the date of the price list (`costSaid` in `src/model/prices.ts`; its sums are tested in `test/month1.test.ts`, tasks 002 to 006). No real call has ever been made, so no real figure has ever been printed.

### J4. Limits are written down; a long task is not cut

`quality/LIMITS.md` is the list. `test/quality.test.ts`, "a long read is not cut short": 20,000 rows and a 9,999 character value stored whole.

### K1. Old rows stay readable by new code

`test/upgrade.test.ts`, "a store made by version 0.1.0 is opened by today's code": a database built from the first commit's table definitions (`test/fixtures/store-0.1.0.sql`) is opened; its document, page, run, reading and row are unchanged; a new read, a conflict, a settle, a comment and the series all work on it. Runs in CI. There has been no release yet, so "the previous release" is the first commit.

### K3. Nothing deletes a user's rows

Same command and output as B5 (`check-reviewed.mjs`): 15 deletes, each listed. Readings of a file read again are marked, not deleted. Partly passed: see the audit for `forget`.

## Level 2 and 3 checks with evidence so far

### C4. Tests can fail (three deliberate breaks)

Each break was made in the working copy, the tests run, and the file restored with `git checkout`.

| Break | Result |
|---|---|
| `src/trust.ts`: the older file wins over the newer | 2 tests fail (`pipeline.test.ts` "the four example files", `upgrade.test.ts` "a store made by version 0.1.0") |
| `src/store.ts`: a re-read no longer supersedes earlier readings | 1 test fails (`upgrade.test.ts` "a file read again does not wipe") |
| `src/model/anthropic.ts`: a message cut off at the size limit counts as whole | 1 test fails (`quality.test.ts` "a model message that did not end whole") |

No mutation score has been measured.

### I1. No known serious vulnerability

```
$ npm audit --omit=dev --audit-level=high; echo $?
2 moderate severity vulnerabilities
0
```

No high or critical. The two moderate ones are `uuid` by way of `exceljs`; see `KNOWN_ISSUES.md`. Runs in CI.

### I8. Workflow actions are pinned

```
$ grep -rn 'uses:' .github/workflows
(prints nothing)
```

The workflow uses no action at all: the code is fetched with git and the job runs in the `node:22` image. The image is named by tag, not by digest, and there is no tool keeping dependencies current. Partly passed.

### L4. Settings match their documentation

```
$ node scripts/check-settings.mjs
Settings agree: 11 settings, each read in src/settings.ts and documented in .env.example.
```

Runs in CI. Three settings were read by the code and not documented before this check was written.

### L1. Every README claim has a proof

```
$ node scripts/check-claims.mjs
Claims: 42 bullets in README.md, each with a row in quality/CLAIMS.md. 26 test, 1 file, 6 limit, 4 how-to, 5 unproven.
```

Run at the commit that added it (after `d562cc3`). Runs in CI. Partly passed: bullets only, not the prose between them; five bullets are marked unproven.

### J5. Health endpoint; a stuck call times out

`test/web.test.ts`, "health": `GET /health` gives 200 and `{ ok: true, model, files }`; with the store closed under it, 503 and the reason. `test/vendor.test.ts`, "a stream that says nothing is given up at the set time": the vendor's real client over a pretend network that accepts the upload and then says nothing; the call ends near the set time with "the model's connection said nothing for 0 s and the call was given up as stuck", and the uploaded copy is asked to be deleted. Partly passed: logs are not structured.

### A3. No dead code

```
$ npx knip --no-progress; echo $?
0
```

`knip.json` names the entry points. Runs in CI (`npm run dead`). The first run, before the clean-up, listed 1 file (the web page's script, which is served and not imported: a false alarm), 25 exports and 16 types.

### J1 (added). The request that asked for a change

`test/web.test.ts`, "the web screen": two changes made from the screen each carry an id of the form `web-<uuid>`, and the two differ. `test/corrections.test.ts`, "task 080": the report's last column is the request; a change made with none named has none.

### L3. The quick start from a clean machine

The CI step "The documented quick start, from nothing" removes `node_modules`, `.env` and the demo's folder, runs `sh setup.sh`, and checks that `.env` and `.reader-demo/reader.db` are there. See the CI run of the commit that added it.

## Closed on 2026-11-22 (each runs in `npm run ci` unless it says otherwise)

| Check | Proof |
|---|---|
| B3 | `test/quality.test.ts`: "a reading's values are held typed in their own table" |
| K3 | `test/quality.test.ts`: "forgetting is a mark and can be undone"; `node scripts/check-reviewed.mjs` |
| J1 | The same test (the `file_log` record), and `test/corrections.test.ts`, tasks 069, 070, 079, 080 |
| M4 | `test/web.test.ts`: "contrast and phone width". Browser at 375 x 812 with 99 cells on screen, 2026-11-22: `scrollWidth` 375, no element past the edge outside a scrolling box (by hand, once) |
| M1 | `test/web.test.ts`: "accessibility": axe, WCAG 2 A and AA, no violation. Contrast by the test above |
| B4, B6 | `test/web.test.ts`: "every route refuses a malformed request at the door" |
| E5 | `test/quality.test.ts`: "a hostile model's output is only data" |
| C1 | `test/no-network.mjs`; `test/quality.test.ts`: "no test can reach outside this machine" |
| C3 | `quality/FLOWS.md`, checked by `node scripts/check-claims.mjs` |
| D1 | `eval/README.md` |
| I2 | `node scripts/licences.mjs`; `THIRD_PARTY_NOTICES.md` |
| A7, J5 | `src/log.ts`; `test/quality.test.ts`: "the log is one JSON object a line" |
| K2 | `test/quality.test.ts`: "the documented upgrade" |
| L1, L2 | `node scripts/check-claims.mjs`: 91 bullets and paragraphs, each with a row |
| L5 | `node scripts/check-paths.mjs` for links inside. The 25 public links fetched with `curl -L` on 2026-11-22: all 200 (by hand, once) |
