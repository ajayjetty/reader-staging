# Quality audit

Reader measured against `QUALITY.md`, the OpenJetty standard, in three levels. The standard's summary says 84 checks; its table has 80 rows (19 at level 1, 43 at level 2, 18 at level 3). This audit goes by the rows. Audited 2026-11-21 at commit `e4e748f`. The proof for every "pass" and "partly" is in [`quality/EVIDENCE.md`](quality/EVIDENCE.md): the command and its output, or the test by name. A verdict with no proof there is not a pass.

**The verdict in one paragraph (updated 2026-11-22).** Every level 1 check passes or does not apply. Reader does not hold level 2: 22 checks pass, 7 count as not applying, and the other 14 all wait on the owner or on a model key. The largest gap is unchanged: **no real model has ever read a file through this code.** Nobody should adopt Reader for PDFs on the strength of this repository until that run exists. Everything that needs neither the owner nor a key is closed.

| | Pass | Partly | Fail | Not run | Does not apply |
|---|---|---|---|---|---|
| Level 1 (19 checks) | 16 | 0 | 0 | 0 | 3 |
| Level 2 (43 checks) | 22 | 9 | 2 | 3 | 7 |
| Level 3 (18 checks) | not audited and none is claimed; two were looked at early and are listed below | | | | |

## Worst first: what still stands between Reader and level 2

Each waits on the owner or a key. The full list, with the steps, is "Owner list for V1" in `STATUS.md`.

1. **C6, D2: no recorded real-model run.** Also holds back D4, D7, E2, E3, E4, F1, F7 and J3, which each need that run.
2. **H4, C5: the real-name sweep.** The owner's; no build lane may hold the list.
3. **H1: `gitleaks`** over the code and history. Not installed here. The repo's own scan runs on every commit and is not a substitute.
4. **L6: a named maintainer and a contact address.**

Not a level 2 gap, but a limit to read: there are no accounts, so the web screen must stay on 127.0.0.1.

## Level 1: private build

| Check | Verdict | What was found |
|---|---|---|
| A2 Boundaries by a check | Pass | `scripts/check-boundaries.mjs`, seven rules, in CI. Reader has no industry modules; the rules are its own boundaries |
| A4 No word decisions | Pass | 185 places listed and reasoned in `quality/word-decisions.json`, kept by a check in CI. The stand-in model and the column map are named exceptions with reasons. One real breach was found and fixed (a locked PDF known by the word "password") |
| A5 Old paths gone | Pass | The two replaced paths have no reference left. Thin evidence: two greps |
| A6 One way to do each thing | Pass | One folder calls the vendor, one file writes SQL, one file reads settings. The default model id had been in two places |
| B1 Strict types | Pass | `tsc --noEmit` exits 0 with `strict` and three more flags |
| B3 Typed stored values | Pass | The rows tables are typed by the schema. `reading_values` now holds every reading's value in a column of its type (text, number, yes/no) with unit, basis, words, page and cell, filled on save and on opening an older store; the whole record stays beside it as JSON. Tested |
| B5 Nothing fails quietly | Pass | No empty catch. 33 catches listed with what each does; 4 are quiet, each with its reason. Two real quiet failures were found and fixed while listing (an unsaid text encoding; a cut-off model message taken as whole) |
| C2 Green on main | Pass | CI green on Linux at this commit |
| F3 Unlisted tool cannot run | Does not apply | Reader runs no tool on a model's request. The one tool, code execution, runs in the vendor's sandbox; nothing the model writes is run on this machine |
| F4 Nothing leaves without a yes | Does not apply, with one thing to know | Reader sends no email, text, post or payment. It does send a file's text to the model vendor, and only when the user runs a read with a key set. `reader read --dry-run` shows what would be sent, with no call |
| F5 No double send | Does not apply | Nothing is sent to a person |
| H2 Secrets from the environment | Pass | One tracked `.env` file, the example, with a name and no value |
| I3 One lockfile | Pass | `package-lock.json`; CI installs with `npm ci` |
| J1 Audit log of changes | Pass, with a stated limit | Corrections, confirmations, settlings, undos and setting aside, restoring or erasing a file are logged with who, when and the request. Who is the name typed, because Reader has no accounts until V3; published in `KNOWN_ISSUES.md` |
| J2 Model calls recorded | Pass, unproven on a real call | Every run stores tokens, calls, time and an estimated cost; `reader runs` prints them. No real call has been made, so the figures have only been seen from tests |
| J4 Limits written; nothing cut | Pass | `quality/LIMITS.md`; a 20,000 row read stored whole. Listing the limits found `reader rows` dropping fields past the eighth without a word (fixed) |
| K1 Old rows readable | Pass | A store built from the first commit's tables opens, keeps its rows and takes new reads; in CI. No release exists yet to upgrade from |
| K3 Nothing deletes a user's rows | Pass | `reader forget` is now a mark: the file and readings stay, the rows are rebuilt, and `reader unforget` brings it all back (tested). Only `--erase --yes`, a person's explicit word, deletes, because privacy (H6) needs a real erase. It is on the reviewed list and logged |
| M4 Web and phone match | Pass | One responsive page. Repeatable: a test holds the viewport and every fixed width under a 375 pixel phone. Measured in a browser at 375 x 812 with rows on screen on 2026-11-22: page width 375, nothing overflows outside a scrolling box |

## Level 2: public alpha

| Check | Verdict | What was found |
|---|---|---|
| A1 One page to find your way | Pass | `ARCHITECTURE.md`, one page; `scripts/check-paths.mjs` fails in CI when a path it names is gone. Written after this audit began |
| A3 No dead code | Pass | `knip` reports no unused file, export or dependency, and runs in CI. Its first run found 25 exports nothing imported (24 were used only inside their own file and are no longer exported; one function and one type were dead and are deleted). Types used only in their own file are allowed to stay exported |
| A7 Config from the environment | Pass | One settings file; the store is a local tool's data folder by design; logs are JSON lines on standard error. Run-log files are made only on request (`--log`) |
| B2 Type escapes counted | Pass | 2, both in `src/store.ts`. This is the first count |
| B4 Input validated at the door | Pass | Each web route has a malformed-input test expecting a 400 and a sentence; change requests are checked by a schema at the door |
| B6 Errors in plain words | Pass | The vendor's message is no longer passed on. A fault inside gets one sentence and goes to the log; tested |
| C1 Clean clone, one command | Pass | `test/no-network.mjs` makes any connection off this machine throw in every test process; CI runs from a clean clone with no key |
| C3 Outcome tests per flow | Pass | `quality/FLOWS.md` names each flow's test and the outcome it asserts, kept by a check |
| C4 Tests can fail | Pass (three breaks) | Three deliberate breaks, each failed a test. No mutation score |
| C5 Made-up fixtures | Partly | Every fixture was written as made-up data. The real-name sweep is the owner's and has not been run |
| C6 Stand-in is not the only proof | **Fail** | It is the only proof of the model flow. Five tests (`test/vendor.test.ts`) now drive the vendor's real client over a pretend network: what is sent and in what order, a whole answer, a refusal, a cut-off answer, a failed delete, a hung call. That exercises this code, not the model, and no pretend answer contains a file written by a sandbox |
| C7 Two-account isolation | Does not apply | No accounts. A limit; see "Worst first" |
| D1 "Working" written down | Pass | `eval/README.md` lists each task's success criteria. The percentage target is set before V2's first scored run |
| D2 Eval set graded on the end state | **Fail for the model** | 51 made-up documents with known right values, graded on stored values. Run only with the stand-in and with column maps. No real-model run, so no pass rate and no cost |
| D3 Bugs become regression cases | Does not apply yet | No users, so no reported bugs. Bugs found while building each have a test |
| D4 What must not happen | Partly | 12 trap documents; the scorer counts invented values. Never run against a real model |
| D7 Tools designed like prompts | Partly | One tool, the vendor's. The prompt is tested for what it must say, which shows the words are there and not that a model follows them |
| E1 Answers from a read, with source | Pass | Every value carries its file, page, cell or box, and words as printed; tested |
| E2 Missing is "not stated" | Pass on what runs | Tested with column maps and in the golden set. Unproven for a real model |
| E3 A failed read is reported as failed | Pass on what runs | Failed pages and failed reads are flagged and store nothing; tested |
| E4 Nothing invented | Partly | The scorer counts invented values and the column-map scorecard shows none. Unproven for a real model |
| E5 Model output is untrusted | Pass | A hostile model output test covers SQL, markup, a spreadsheet formula, a wrong type, an odd key and a broken line |
| F1 File text is data, not instructions | Partly | The file goes to the sandbox as a file, not into the instruction, and both instructions (for a document and for a single page) say the file's text is data, not instructions. No eval case with a hidden instruction has run against a real model |
| F2 Least power, tools rated | Does not apply | One vendor tool, no tools of Reader's own |
| F6 Model-written queries read-only | Does not apply | The model writes no query |
| F7 Secrets not reachable by asking | Not run | No eval case. The key is never placed in a prompt |
| G1, G2 Isolation by the database | Does not apply | No accounts. A limit |
| H1 No secret in code or history | Not run | `gitleaks` not run. `scripts/scan.sh` runs on every commit |
| H4 No real names | Not run | The owner's sweep. No lane that builds may hold the list |
| I1 No serious vulnerability | Pass | No high or critical. Two moderate (`uuid` through `exceljs`), listed in `KNOWN_ISSUES.md` |
| I2 Licences compatible, list published | Pass | No package with an unstated licence is installed: `buffers`, reached only by a streaming reader Reader does not use, is replaced by a small stand-in. `THIRD_PARTY_NOTICES.md` is generated and checked in CI |
| J3 Cost and latency published | Partly | `docs/PERFORMANCE.md` has dated figures for reads with no model. None with a model |
| J5 Health endpoint, stuck call times out | Pass | Health endpoint, a tested timeout for a hung call, and structured logs |
| K2 Upgrading documented | Pass | `UPGRADING.md`, and a test that walks it: copy an old store, open it with new code, restore the copy |
| K5 Rollback | Does not apply | Nothing is deployed |
| L1 Every README claim has a proof | Pass | All 91 bullets and paragraphs of the README have a row in `quality/CLAIMS.md`, kept by a check. Six are marked unproven and the README says so |
| L2 README promises nothing unbuilt | Pass | Reviewed against L1. The model flow is labelled as built and not run, in the status line and the limits |
| L3 Quick start from a clean machine | Pass | CI removes what it installed and runs `sh setup.sh`, the documented quick start, in the `node:22` image with no key, then checks that the demo wrote its store |
| L4 Settings documented | Pass | A check in CI; it found three undocumented settings |
| L5 Links work | Pass | Links inside the repository are checked in CI. All 25 public links were fetched on 2026-11-22 and answered 200 |
| L6 Standard files | Partly | All five files are there now. No maintainer is named and no contact address is written, in `SECURITY.md` or in `CODE_OF_CONDUCT.md`: the owner's step before publishing |
| M1 Accessibility | Pass | axe finds no WCAG A or AA failure on the screen with rows (in CI); a test holds every text colour at 4.5:1 or better in light and dark |

## Level 3, looked at early

| Check | Verdict | What was found |
|---|---|---|
| A8 Reviewable files | Partly | `src/store.ts` was 1,373 lines and is 733 since it was split (`src/store/save.ts` 384, `src/store/corrections.ts` 328, `src/store/forget.ts` 68); next are `cli.ts` and `mapread.ts`, about 600 and 520. One function, `projection`, is about 240 lines |
| I8 Dependencies kept current, actions pinned | Partly | The workflow uses no action. The image is named by tag. No update tool is configured |

## What was fixed because of this audit

In commit order, each with its test: readings deleted on a re-read are now kept and marked (`c41d60e`); a locked PDF known by a word in an error message, the default model id in two places, three undocumented settings (`e166459`); an unsaid text encoding, three empty catches in the web page (`abe0b9f`); a cut-off model message taken as whole, fields dropped from a listing without a word (`e4e748f`).

## Order of work from here

`VERSIONS.md` decides it. V1's remaining items are the owner's and are listed in `STATUS.md`.
