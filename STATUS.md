# Status

Updated 2026-12-04. This file is kept current after every finished task, so that anyone (a person, another account, another AI) can continue from this repository alone.

## Resume here (2026-12-04)

**Where things are.** Private repo `ajayjetty/reader-staging`. Nothing is public.

| Branch or tag | Commit | What it is |
|---|---|---|
| `main` | `d8fca7b` | The hand-test build. Kept still until the hand test passes |
| tag `hand-test-2026-11-29` | `d8fca7b` | The build `HAND-TEST.md` was written for |
| `work/next` | the newest commit on it | All work since 2026-11-29: V1 tasks 016 and 017; early V2 and V3 tasks; the golden-run trace and fixes; plan builds 13 and 14 |

**Done and proven since 2026-11-29**, each by tests run on this machine:

- The first real reads written up.
- Scorecards on the screen and in the README.
- A queue that survives a kill.
- What changed between dates, on the screen.
- Metrics.
- A soak run of 1,000 files.
- The 2026-11-30 golden run traced to its causes and fixed.
- Plan build 13, the data cleaner (`reader clean`).
- Plan build 14, the contract check (`reader contract-check`).

**Done on 2026-12-04**, each by tests run on this machine:

- The real-model retest traced: 2,120 right, 22 kept as printed, 7 wrong, 6 missed, 0 invented (`docs/GOLDEN-RUNS-2026-12.md`). No document failed, so it did not exercise the dropped-document fix.
- Units are scored. The model is told never to supply one; unproven until a paid run.
- Large CSVs are read a row at a time. Speed and cost, with and without a model, are in `docs/PERFORMANCE.md`.
- A value after a long run of blank rows names its right cell.
- `READER_OFFLINE=1`, and the tested list of what leaves the machine (`SECURITY.md`).
- `reader parsers`: the programs the model wrote can be read, approved and set aside.
- `sbom.cdx.json`: every package Reader ships, made and checked by `scripts/licences.mjs`.

**Not committed, on purpose: one change, in `git stash` on this machine only.** It is "Actions rule of 2026-12-03": the workflow file back for `main` and pull requests, a minutes check in `scripts/ship.sh`, and the rule in this file. The permission check blocked committing it twice; it waits for the user's own yes. On a new machine it is not there. Redo it from the rule as written under "Rules for whoever continues" if the user agrees.

**Open:**

- V1's gate: the owner list below.
- The owner's yes to paid runs. Their expected costs are in the section on the golden run.
- A paid read of the three made-up contracts. Their answer keys are written (`examples/contracts/keys/`), not yet run against anything.

**Next:** free items that need nobody, from V2 and V3: 057 (tables across pages: made-up files with keys), 125 (a progress view). Then the items under "Proposed next".

**To resume:**

```bash
git clone <the private repo> reader
```

```bash
cd reader
```

```bash
git switch work/next
```

```bash
sh setup.sh
```

```bash
sh scripts/local-check.sh
```

```bash
READER_MODE=replay READER_RECORDINGS=eval/recordings npm run reader -- eval --name replay-latest --out /tmp/cards
```

Read this file, `VERSIONS.md` and `QUALITY-AUDIT.md` first. Ship every step with `sh scripts/ship.sh "message"`: it runs every check, then commits and pushes the branch it is on.

## Where work happens now (2026-11-29)

- **`main` is the hand-test build and stays still** (tag `hand-test-2026-11-29`, `HAND-TEST.md`).
- **New work is on the branch `work/next`**, pushed to the private repo after every step. `scripts/ship.sh` pushes whichever branch it is on.

## The paid golden run (2026-11-30), traced

`docs/GOLDEN-RUN-2026-11-30.md`. As measured: 909 right, 3 wrong, 329 missed, 213 invented on 26 of 51 documents; about $4.04, short. 209 of the missed and 207 of the invented came from one shortened key field, 120 missed from three lost connections, 6 invented are real. 76 of the "right" were credit for rows never read. Fixed, each with a test that failed first. **Replay after the fixes: 1,075 right, 6 kept raw, 11 wrong, 0 missed, 6 invented on 23 documents. ALREADY SEEN: not a score.** Expected cost of re-runs (none run): the three lost $0.57; the five that need a fresh answer $0.95; the 25 unread $4.73; everything $9.27. `STATUS.md` spend before this run was at least $1.2889.

## The paid runs of 2026-12-03 and 12-04 (traced 2026-12-04)

`docs/GOLDEN-RUNS-2026-12.md`. The 15 documents lost on 12-04 all went silent at the model for 300 s, one after another; that points to the vendor's side, by inference. **Reader's fault, fixed:** a failed document was dropped instead of read again. `reader eval --retry-failed 2` reads it again after a minute, and the run script uses it and keeps each run's scorecard under its own name. **The one invented value** is "Shims" put under the catch-all "other" in one answer for ex-01; the instruction now forbids that, which is unproven until a paid run. Since the 11-30 change, all 14 recorded answers for ex-03 had no invented category.

## Builds 13 and 14 of the plan (2026-12-03)

- **13, Data cleaner: built.** `reader clean <sheet or CSV>` writes `<name>.clean.csv` and `<name>.changes.csv`. It changes form only (spaces, figures, signs into a unit, dates into YYYY-MM-DD, blank marks); a column it cannot settle is left as written and said. Tested in `test/clean.test.ts`.
- **14, Contract check: built.** `reader contract-check --usual <file>` and the starter schema `contract_terms`; `docs/CONTRACT-CHECK.md`. The comparison is proven with no key; reading real contracts is not. Three made-up contracts in `examples/contracts/` wait for a paid read; their answer keys are in `examples/contracts/keys/`.
- **15, Collections: built (drafts only).** `reader collections --as-of <day>` writes one reminder draft per customer and sends nothing; files that disagree about an invoice put it on a check-first list. `docs/COLLECTIONS.md`. Proven with no key on a made-up register.
- **19, File reader toolkit: built.** `docs/TOOLKIT.md`: the library's surface, what code can rely on, and three runnable examples in `examples/toolkit/` (a sheet with no model, your own schema, your own model). A test runs all three. Not published to npm.
- **The Actions rule of 2026-12-03 is not committed.** The permission check blocked the commit twice; the change waits in `git stash` ("Actions rule of 2026-12-03") until the user allows it.

## Proposed next (2026-11-29), for the desk and the owner

**V1's gate still waits on the owner** (list below). V2 and V3 work since 2026-11-29 is on `work/next` by the desk's order, and its ticks are marked early and do not count.

Done on `work/next`: 016, 017 (V1); 031 to 034; 099, 127, 130; 120 partly.

| Proposed | Why | Needs |
|---|---|---|
| Run `scripts/real-model-eval.sh` | Unlocks 011, 026, 030, 067 and most open quality checks. Nothing else moves Reader as much | the owner's yes to a paid run |
| 075: save the good pages, queue the failing ones | Today one bad read holds the whole file | a yes: it changes "held for review, nothing saved" |
| 124: migrations | "Reversible" conflicts with the rule that a store is only ever added to | a ruling on which wins |
| 120, rest: several files at a time | Reads are one at a time by design today | a design choice |
| 059 to 062, 123, 134: OCR, Docling, Postgres, container | Scans, hard tables, volume | a yes to downloads |
| 133: Windows | Never run on Windows | a Windows machine (no hosted CI, by rule) |
| 035, 036: old `.xls` | The registry's reader has two high advisories | the owner's decision |
| 046: large files in bounded memory | Memory grows with the file | nothing; large and risky, so proposed before starting |
| 083, 084, 136 | Screen reader pass, timed check, operations guide | a person |
| Merge `work/next` into `main` after the hand test | Keeps the hand-test build still until then | the hand test's result |

## Progress by version

Reader moves version by version (`VERSIONS.md`): finish a version and pass its gate before any task of the next. This table is the output of `node scripts/versions.mjs`.

| Version | What it is | Tasks | Ticked and counted | Ticked early (not counted) | Open | Gate |
|---|---|---|---|---|---|---|
| V1 (current) | The first real read, honest and safe | 001 to 017 (17) | 15 | 0 | 2 | open |
| V2 | Measured accuracy; spreadsheets and PDFs | 018 to 068 (51) | 0 | 39 | 12 | not started |
| V3 | A person in the loop; repeated reports; any model; volume; controls | 069 to 152 (84) | 0 | 31 | 53 | not started |
| V4 | Storage, schemas, 1.0 | 153 to 200 (48) | 0 | 0 | 48 | not started |

**V1's gate is failed, and only the owner's list below stands in its way.** Level 1 holds (16 pass, 3 do not apply). Level 2: 23 pass, 7 do not apply, 13 wait on this list. The build lane has nothing left in V1 and does not start V2.

## Owner list for V1

Only the owner can do these. Nothing here has been done or assumed.

1. **The broadest real-model test is ready for the desk to run** (budget raised to the $350 credits on 2026-11-27): `sh scripts/real-model-eval.sh`. All 51 golden documents, each read capped at $1.50, the run stopped once its estimate reaches $60, about an hour. The scorecard says what each case and the whole run cost. **Run it in the background, never under a two-minute limit.** Afterwards: review `eval/recordings`, `eval/scorecards/real-claude-opus-5-5.*` and the log in `docs/runs/` before committing them.
2. **The owner's 15-minute hand test:** `HAND-TEST.md`, five cases, no key.
1. **Approve any further paid read.** Reader's $2.00 test share is treated as used, so no paid call runs without the owner's yes. Free first step, with the key in the environment: `npm run reader -- read examples/files/2-stock-export-quorrin.xlsx --schema price_list --dry-run --count` measures the request with the vendor's counting call. Then `sh scripts/first-real-read.sh 3`, whose cap stays at $0.40. Task 011 and the full eval follow; the eval needs its own budget, and it is what closes D2, D4, D7, E2, E3, E4, F1, F7 and J3.
2. **Task 012: read three of your own real files** on your machine and judge the results. No content of them enters the repository.
3. **Walk part B of `MANUAL_TEST.md` by hand** once the key is in.
4. **Run the real-name sweep:** `sh scripts/name-sweep.sh` with your own list (H4, C5). No build lane may hold it.
5. **Run `gitleaks detect --no-banner`** over the repository and its history (H1). It is not installed here.
6. **Settle three answer keys** (pl-02, pl-08, ex-03) before the next paid run: the questions are in `docs/GOLDEN-RUNS-2026-12.md`.
7. **Settle the name.** "Reader" is a working name.
8. **Say yes to publishing.** The repository stays private until then.

## Documentation

The README is the starting point: what it is, who it is for, a real screenshot, a quickstart re-run from a clean clone (`sh setup.sh`, then the tests passing), configuration, architecture, use cases, limits and roadmap. `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md` and issue and pull request templates are in place. Nothing is published.

## Release review (2026-11-24)

Seven independent reviewers checked V1, one lens each: cost and cap, correctness, failure handling, security, the first run from a clean clone, honesty of claims, and whether tests catch deliberate breaks. Their findings were confirmed against the code before any fix. Fixed, each with a test:

- **Cost and cap:** a page call was not limited to what the cap had left. A cut-off page answer dropped its cost. A call the cap could not pay for was still sent with 1,024 tokens. A resumed turn's output limit counted only the instruction, not the conversation it re-reads.
- **Correctness:** a value a person chose from one file kept showing, credited to that file, after the file was forgotten or erased. Now the choice lapses with the file, and an erase wipes the copied value.
- **Failure handling:** a read held for review told its caller it cost nothing.
- **First run:** the commands after the demo looked at an empty store and printed nothing. They now name the demo's folder, and an empty store says so.
- **Honesty:** the third try's cost was called measured though its usage is short; it is now a lower bound. Two stale test counts are gone.
- **Tests:** no test covered forgetting rows that state no key; one does now.

The security reviewer found nothing it could reproduce.

## Real-model spend so far (limit for Reader: $2.00)

| Read | File (made-up) | Result | Tokens in / out | Estimated cost |
|---|---|---|---|---|
| 1 | `1-price-list-brindlewick.pdf` | saved, 11 of 11 rows | 43,738 / 6,798 | $0.3109 |
| 2 | `4-price-list-brindlewick-november.pdf` | saved, 8 of 8 rows, kept parser, price change 0.18 to 0.19 flagged | 48,251 / 2,952 | $0.2520 |
| 3, first two tries | `2-stock-export-quorrin.xlsx` | stopped part way; nothing stored | **not recorded** | **unknown** |
| 3, third try | `2-stock-export-quorrin.xlsx` | ended by the cap, nothing saved; 202.1 s. The run log marks the usage as short: it is the least the call cost | at least 76,399 / 8,670 | at least $0.4790 |
| 3, fourth try (2026-11-26, $0.60 cap) | `2-stock-export-quorrin.xlsx` | **saved, 8 of 8 rows**; 69.2 s; the cache worked: 23,809 tokens read from it, 17,341 written | 10 in, 23,809 from cache, 17,341 to cache / 7,774 out | $0.2470 (cache reads and writes at their listed prices) |
| | **Known total** | | | **at least $1.2889, plus the two unrecorded tries. The vendor's usage page has the true figure** |

**Why read 3 cost so much.** The request itself is small: an 8,486 character instruction, a 7,995 byte workbook and 892 bytes of its text. The size comes from the vendor's sandbox loop, which re-reads the whole conversation at every step (up to 10 steps before a pause), and Reader sent no cache mark, so every step paid full input price (`cache_read` was 0 on every recorded run). The model's printed output was re-read at every later step too. How many steps read 3 took was not recorded.

**Fixed, with no paid call and with no file content hidden:**

- The request now asks the vendor to cache the loop's re-reads.
- The instruction tells the model to print counts and failing lines only, while its parser still reads the whole document.
- **The cap looks ahead.** It ends the call before a sandbox step that would pass it, and limits the model's output to what the cap can pay for. Tested over a pretend vendor: a loop that would have cost $1.80 under a $0.10 cap stopped inside $0.10.
- **A finished answer is no longer thrown away.** The vendor reports a call's use as it ends, and the old cap acted on that report. Whether the third try had finished when the cap fired is not known: its record says only that the cap was reached and the usage is short. Either way, an answer that has finished is now kept, and the overrun is said.
- Cache writes are priced at the listed write price.

**What the cap cannot promise.** Hidden thinking is not visible in the stream, so the look-ahead can still run low. The limit on output is the backstop.

**Token count before a call: not measured yet.** The vendor's counting call needs the key, which this session does not read. `--dry-run --count` is built and tested against a pretend vendor. What is measured without a key: 8,486 characters of instruction and 892 bytes of text.

**Expected cost of one more read of this workbook: not known.** The last try cost at least $0.479, and that figure is short. Caching, shorter printed output and the look-ahead cap should lower what one more try spends, and the cap should stop it inside $0.40. None of that is measured on the real model, so no figure is given. Hidden thinking cannot be seen, so the cap is an estimate, not a promise.

## Choices made without asking (2026-11-22), under the hard rules and `QUALITY.md`

- **Meaning:** code holds no list of words for yes and no. A column map must name them, or it is refused.
- **Forget (K3):** `reader forget` is now an undoable mark and leaves the data on disk. `--erase --yes` deletes for good, because privacy needs a real erase.
- **Who (J1):** a typed name counts for V1, with the limit published, because accounts are V3 work.
- **`buffers@0.1.1` (I2):** states no licence, so a small stand-in in `vendor/buffers-not-used` replaces it. Reader does not use the streaming reader that needs it.

59 ticks in V2 and V3 were built before their version came. They are marked "Early" in `TASKS.md`, the code stays, and they do not count until proved again at their version. No version has passed, so there is no git tag.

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
- `TASKS.md` 018, 019, 024: `docs/EVAL.md` (how the score works), the golden set in `eval/golden/`, and `npm run eval`, which writes a scorecard to `eval/scorecards/`. The committed stand-in scorecard is checked against a fresh run by a test.
- `TASKS.md` 020 to 023: a generator that makes a document and its answer key from one description (`eval/make/`), and thirty made-up golden documents: ten invoices, ten inspection sheets, ten price lists, each a layout of its own (PDF tables, PDF cards, sheets, CSV, fixed-width text). Each passes its own check: every stated value is found in the text Reader extracts from the file. No model has read them yet.
- `TASKS.md` 025: a recorded-model mode (`READER_MODE=record` saves a model's answers, `READER_MODE=replay` plays them back with no key), proven with the stand-in.
- `TASKS.md` 029 and 049: the layout fingerprint measured (`npm run measure:fingerprint`), found weak (8 of 30 pairs of one layout matched), rebuilt on the template's own words (30 of 30 on the same documents; not yet tested on layouts made after the change).
- `TASKS.md` 028: twelve trap documents with keys (`eval/make/traps.ts`). The golden set is now 51 made-up documents; 42 of them wait for a real model.
- `TASKS.md` 044, brought forward: **Reader reads real files with no key.** `reader read --map map.json` reads a sheet, a CSV or a text table by the user's own column map, in code, with no model (`src/mapread.ts`). Scored over the 24 golden documents that are not PDFs (`eval/scorecards/column-map.md`): 969 right, 9 kept raw, 0 wrong, 0 missed, 0 invented. The maps were written by the generator, so that is the best case.
- `scripts/ship.sh "message"` runs the type check, the tests and the scan, and only then commits and pushes.
- `TASKS.md` 045, brought forward: the column-map builder in the web screen (tick "Read sheets and CSVs by a column map"). Checked in a browser at desktop and phone width.
- `docs/USE-CASES.md`: nine worked use cases for builders, startups and enterprises, each saying what is proven today. `docs/LAUNCH-POST-DRAFT.md`: a draft launch post in the owner's voice, not published, with three places marked to fill from real runs.
- `TASKS.md` 027: the scorecard gate is proven to bite (a reader broken on purpose, inventing or getting one thing wrong, no longer gives the committed card).
- `TASKS.md` 047: CSV dialects (a byte-order mark, Windows-1252, UTF-16, a line break inside a quoted cell, semicolon, tab and pipe separators).
- `TASKS.md` 037: each sheet of a workbook is a page of its own; a value from the second sheet says page 2, and the page knows its sheet's name (shown in the web screen's source panel).
- `TASKS.md` 038: a value read from a sheet or a CSV carries its cell (`D9`), stored beside it, exported, and shown in the web panel as `Stock!D9`.
- `TASKS.md` 039 to 043: a workbook read as it really is. A value merged down a column reaches every row it covers; a formula gives its stored result; hidden rows, columns and sheets are read and named; a number is given as the sheet shows it ("$1,204.50", "12.5%"). Each of these is said in a flag on the read. A column map can also carry a `keyPattern`, the user's own pattern for what a row's key looks like.
- `TASKS.md` 046, partly: a large CSV measured (`docs/PERFORMANCE.md`: 20,000 rows in 1.0 s and 214 MB; 100,000 rows in 4.3 s and 486 MB). The save was 17 times slower before an index on the row key was added. Memory still grows with the file; the task stays open.
- `TASKS.md` 048: a file's own count and totals are checked against the rows read (a column map's `stated`); a difference is said with both figures; a total line is never a row and never fills one.
- The layout fingerprint tested on ten harder pairs made after its rule was fixed (`eval/make/fair.ts`): 4 of 10 matched. A second, looser key was added (the row of headings alone), used when the fingerprint misses: 8 of 10 are now found, with 1 more loose match among 1,173 pairs of different layouts. All of it is in `eval/scorecards/fingerprint.md`, misses included.
- `TASKS.md` 050 and 051: `docs/SPREADSHEETS.md` (what is proven for spreadsheets and what is not), and a worked example that runs with no key: `npm run example:suppliers` (twelve suppliers' lists in twelve layouts into one table).
- Two different files that share a name are told apart: the second is kept as `name (2).ext`, flagged on the read, and every value from it says so.
- A bug fixed on the way: a very small but valid file (under 20 characters) was refused as empty.
- `TASKS.md` 052, 053, 055: a PDF's words are kept with their places; a value read from a PDF gets a box round its printed words, settled by its row's key; the web panel draws the page from its words with the value boxed. On the three example PDFs every stated value is boxed (86, 17, 64), and on the price list each box is checked to be in its own column and row.
- `TASKS.md` 063: a PDF locked by a password says so and says what to do; a cut-off PDF says it is damaged; a PDF that only limits printing is read.
- `TASKS.md` 054: a true picture of a PDF's page, made on this machine when asked for, with the value's box laid over it in the web panel.
- `TASKS.md` 066: Word files (`.docx`) are read: paragraphs in order, each table row a line of cells (so a column map reads a table in a Word file), tracked changes read as accepted and said in a flag. Proven on a hand-built file only.
- `TASKS.md` 064: what is typed into a fillable PDF's form fields is read from the fields themselves (it is not in the PDF's text), by name, and can be boxed.
- `TASKS.md` 058 and 065: a page stored sideways is read and its words placed as the page is shown; a heading that says figures are in thousands is carried as each figure's basis, and the figure is never multiplied. 056 is partly done (see the task).
- `TASKS.md` 069, 070, 072, 079: a person can correct a value (`reader correct`); the correction shows over every file from then on, is kept with who, when and why, never changes a reading, and can be undone. A person can confirm a value (`reader confirm`). Each field says whether it is corrected or confirmed (`<field>__by`).
- `TASKS.md` 071 and 073: in the web screen, a "To check" list of what Reader could not settle (values kept as words, flags of each file's last read); click one to see its source and correct or confirm it there. Checked in a browser at desktop and phone width.
- `TASKS.md` 074 and 080: a disagreement can be settled by choosing which file's value shows (`reader settle`, or a button beside each disagreement in the web screen); a report of everything a person changed (`reader corrections --format csv`).
- `TASKS.md` 086, 087, 090 to 093, 098, 101, 102: repeated reports as one table over time. `reader series` gives one row per key per date (wide or long), `reader gaps` says where it has holes and fills none, `reader diff` says what changed between two dates. A worked example reads a made-up year of monthly lists with no key (`npm run example:year`); `docs/ANALYSIS.md` says what the data set is and is not.
- `TASKS.md` 094 and 100: a schema that changed since the last read is said on the read, and the series converts a changed unit; `reader gaps --every month` reports a month with no file.
- `TASKS.md` 131, brought forward: `reader forget <file> --yes` deletes a file and everything read from it (and `--older-than <date>` every file added before a date); rows it fed are put together again from what is left.
- `TASKS.md` 121 and 129, brought forward: `reader watch <folder>` reads files as they arrive (by a saved column map with no model when the layout has one) and moves them to `done/` or `failed/`; the same report saved twice under other bytes is said on the read. A column map that reads a file is now kept for its layout wherever it was used (command, web screen, folder).
- `TASKS.md` 132, brought forward: `reader backup <folder>` and `reader restore <folder>`.
- `TASKS.md` 081 and 082: a note can be left on a value for the next reviewer; every undisputed value of a file can be confirmed in one go, with the disputed and the untyped ones listed for a person.
- The full suite passes on every push (CI); `npm test` prints the count.

## Not proven

- **The real-model path has never been run** (`src/model/anthropic.ts` type-checks only). No key is on file for this project. `MANUAL_TEST.md` part B is the first live run.
- Starter schemas `invoice_lines` and `equipment_readings` have never been read against.
- Built on macOS; the checks and tests also run on Linux in CI. Never run on Windows. No speed or cost figures with a model.
- The real-name sweep is the owner's (`scripts/name-sweep.sh`).

See `KNOWN_ISSUES.md` for the full list.

## Quality (this outranks the task count, by the owner's order)

The code is held to `~/Desktop/Claude Projects/OpenJetty-plan/QUALITY.md`. Read `QUALITY-AUDIT.md` first: every check, its verdict, worst first. `quality/EVIDENCE.md` has the proof for each pass (command and output, or CI link). `quality/LIMITS.md` lists every limit in the code.

- Level 1: 16 pass, 3 do not apply. Level 2: 23 pass, 7 do not apply, 13 wait on the owner's list. Not level 2.
- **No GitHub Actions, on any project (the owner's permanent rule, 2026-11-30): trigger no workflow, add no workflow file, never turn Actions on, never wait for or cite CI.** The workflow file is removed. The same checks run on the laptop: `sh scripts/local-check.sh` (a clean clone, `npm ci`, `npm run ci`, `npm audit`, the quick start), one heavy job at a time, at most 3 cores, nice 19, 4 GB. Report the command and its result. `scripts/ship.sh` runs the checks before every commit.
- Six rule checks (`npm run rules`). Four have a reviewed list a person must update when the code changes: `check-boundaries` (who may import what), `check-no-word-decisions` (`quality/word-decisions.json`), `check-reviewed` (every catch and delete, `quality/reviewed.json`), `check-claims` (every README bullet, `quality/CLAIMS.md`). Two compare files: `check-settings` (`.env.example` against `src/settings.ts`), `check-paths` (paths named in `ARCHITECTURE.md` and the like exist).
- Next quality work: none in V1 without the owner.
- Tick a task only with its evidence (`EVIDENCE.md`, made by the ship script; a ticked task with none fails the ship).

## Plan

- `docs/STATE-OF-THE-ART.md`: what the best paid and open tools do, sourced, with the gap list against Reader.
- `ROADMAP.md`: twelve months, December 2026 to November 2027. Targets.
- `TASKS.md`: 200 numbered tasks with proofs. Tick a box only when its proof is in the repository.

## In progress

V1's gate, the items that need no key. A task or check that needs a key or the owner is not skipped: it is a gate item, named above, and the gate stays failed until it is done.

## Next task

The current version is V1. The next step is item 1 of the "Owner list for V1" above. Do not start any task from 018 up until V1's gate has passed and is tagged.

To ship a change: `sh scripts/ship.sh "message"`. It runs the type check, the linter, the format check, the rule checks, the dead-code check, the tests, the evidence check and the scan, and only then commits and pushes to the private repository.

## Rules for whoever continues

**Laptop (the owner's permanent rule):** all lanes together use at most half the CPU, memory (8 GB) and power. Every build, test or script runs through `$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh <label> nice -n 10 <command>`, one heavy job on the whole Mac at a time. `scripts/ship.sh`, `local-check.sh`, `real-model-eval.sh` and `first-real-read.sh` wait for that slot themselves. Test runners use 1 worker. No parallel sub-agents.

GitHub Actions, the owner's rule of 2026-12-03: it runs on pushes to `main` and on pull requests; all projects share 2,000 minutes a month. Push to `main` or open a pull request only when a step is finished and the local check passes. Run `python3 "$HOME/Desktop/Claude Projects/OpenJetty-plan/tools/actions-meter.py"` first, and stop at 1,800 minutes. (The note above saying there is no hosted CI records the rule of 2026-11-30, which this replaced; the workflow file is not on `work/next`.)


Commit and push after every step, so no work is ever lost (the owner's rule, 2026-11-27): `sh scripts/ship.sh "message"` runs every check, then commits and pushes. Private repo only; publishing is the owner's yes. Made-up data only; no real names, addresses, phones or documents. No em dashes. No invented numbers: unmeasured means no figure. One job at a time on the laptop, `nice -n 10`, at most 2 test workers. Update this file, commit and push after every finished task.
