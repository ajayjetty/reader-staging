# Quality audit

Reader measured against `QUALITY.md`, the OpenJetty standard, in three levels. The standard's summary says 84 checks; its table has 80 rows (19 at level 1, 43 at level 2, 18 at level 3). This audit goes by the rows. Audited 2026-11-21 at commit `e4e748f`. The proof for every "pass" and "partly" is in [`quality/EVIDENCE.md`](quality/EVIDENCE.md): the command and its output, or the test by name. A verdict with no proof there is not a pass.

**The verdict in one paragraph.** Reader is at level 1 (private build) with three checks only partly met, and it is not at level 2. The largest gap is not in this table's count: **no real model has ever read a file through this code.** There is no key on file for this project, so every test runs the stand-in model or a column map. Everything about parsing spreadsheets, storing, merging, correcting and tracing values is tested on stored results. Everything about the model writing a parser is tested only up to the edge of the vendor's API. Nobody should adopt Reader for PDFs on the strength of this repository until that run exists.

| | Pass | Partly | Fail | Not run | Does not apply |
|---|---|---|---|---|---|
| Level 1 (19 checks) | 12 | 4 | 0 | 0 | 3 |
| Level 2 (43 checks) | 10 | 20 | 2 | 4 | 7 |
| Level 3 (18 checks) | not audited and none is claimed; two were looked at early and are listed below | | | | |

## Worst first

What a person deciding whether to adopt this should read before anything else.

1. **C6, D2: the real-model path has no recorded run.** Fail. The stand-in is the only proof that the model flow works, which is exactly what C6 forbids. Needs a key for this project (the owner's step). Until then the README must not state how the model behaves as fact.
2. **L1, L2: the README's claims.** Was a fail when this audit began; now partly met. Every bullet has a row in `quality/CLAIMS.md`, kept by a check; five bullets are marked unproven and say so in the README. Mapping them found the README describing the layout fingerprint wrongly, now corrected.
3. **G1 to G4, C7: there are no accounts.** Does not apply as written, and that is a limit, not a pass: Reader is one person's store on one machine, and the web screen listens on 127.0.0.1 with no sign-in. It must not be put on a network.
4. **A8: `src/store.ts` was 1,373 lines.** Was a fail when this audit began. Split since into four files behind the same boundary, the longest 733 lines. One function of about 240 lines remains.
5. **A1, K2, L6: missing documents.** Were fails when this audit began; written since (`ARCHITECTURE.md`, `UPGRADING.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`). Still missing: a named maintainer and a contact address, which are the owner's.
6. **K3: `forget` deletes for real.** Partly. See below.
7. **B3: readings are stored as JSON.** Partly. See below.
8. **J5: no health endpoint.** Was a fail when this audit began; a health endpoint and a hung-call test were added since. Logs are still plain lines.
9. **H1, M1: tools not yet run.** `gitleaks` and an accessibility checker have not been run, and links to the web have not been fetched (`knip` has run since the audit began, and is clean; links inside the repository are checked). The repo's own secret scan (`scripts/scan.sh`) runs on every commit; it is not `gitleaks`.

## Level 1: private build

| Check | Verdict | What was found |
|---|---|---|
| A2 Boundaries by a check | Pass | `scripts/check-boundaries.mjs`, seven rules, in CI. Reader has no industry modules; the rules are its own boundaries |
| A4 No word decisions | Pass | 185 places listed and reasoned in `quality/word-decisions.json`, kept by a check in CI. The stand-in model and the column map are named exceptions with reasons. One real breach was found and fixed (a locked PDF known by the word "password") |
| A5 Old paths gone | Pass | The two replaced paths have no reference left. Thin evidence: two greps |
| A6 One way to do each thing | Pass | One folder calls the vendor, one file writes SQL, one file reads settings. The default model id had been in two places |
| B1 Strict types | Pass | `tsc --noEmit` exits 0 with `strict` and three more flags |
| B3 Typed stored values | **Partly** | The rows tables, which are what a user queries, are typed by the schema with unit, basis, words and place in typed columns; a test checks it. But the readings (the record every row is built from) hold their cells as JSON in a text column. The values inside are typed JSON, not free text, yet SQLite cannot enforce or index them |
| B5 Nothing fails quietly | Pass | No empty catch. 33 catches listed with what each does; 4 are quiet, each with its reason. Two real quiet failures were found and fixed while listing (an unsaid text encoding; a cut-off model message taken as whole) |
| C2 Green on main | Pass | CI green on Linux at this commit |
| F3 Unlisted tool cannot run | Does not apply | Reader runs no tool on a model's request. The one tool, code execution, runs in the vendor's sandbox; nothing the model writes is run on this machine |
| F4 Nothing leaves without a yes | Does not apply, with one thing to know | Reader sends no email, text, post or payment. It does send a file's text to the model vendor, and only when the user runs a read with a key set. `reader read --dry-run` shows what would be sent, with no call |
| F5 No double send | Does not apply | Nothing is sent to a person |
| H2 Secrets from the environment | Pass | One tracked `.env` file, the example, with a name and no value |
| I3 One lockfile | Pass | `package-lock.json`; CI installs with `npm ci` |
| J1 Audit log of changes | **Partly** | A correction keeps the old value, the new value, who, why, when and (since this audit began) the id of the request that asked: one per call from the web screen, one per run of the command. An undo records when, who and the request. A re-read keeps the earlier readings. What remains is not a gap in the log but in what it can vouch for: who is whatever name the person typed, because there are no accounts to check it against |
| J2 Model calls recorded | Pass, unproven on a real call | Every run stores tokens, calls, time and an estimated cost; `reader runs` prints them. No real call has been made, so the figures have only been seen from tests |
| J4 Limits written; nothing cut | Pass | `quality/LIMITS.md`; a 20,000 row read stored whole. Listing the limits found `reader rows` dropping fields past the eighth without a word (fixed) |
| K1 Old rows readable | Pass | A store built from the first commit's tables opens, keeps its rows and takes new reads; in CI. No release exists yet to upgrade from |
| K3 Nothing deletes a user's rows | **Partly** | Readings are now marked superseded, not deleted (they were deleted before this audit). 15 deletes are listed: derived tables, scratch, the vendor's copy. The exception is `forget`, which erases a file and everything read from it, for real and for good. That is deliberate (H6 requires an erase that removes every copy) and it conflicts with "can be undone". The undo is a backup |
| M4 Web and phone match | **Partly** | One responsive page. Checked by hand at phone width on 2026-11-21, which cannot be re-run. No change note per screen, no automated check |

## Level 2: public alpha

| Check | Verdict | What was found |
|---|---|---|
| A1 One page to find your way | Pass | `ARCHITECTURE.md`, one page; `scripts/check-paths.mjs` fails in CI when a path it names is gone. Written after this audit began |
| A3 No dead code | Pass | `knip` reports no unused file, export or dependency, and runs in CI. Its first run found 25 exports nothing imported (24 were used only inside their own file and are no longer exported; one function and one type were dead and are deleted). Types used only in their own file are allowed to stay exported |
| A7 Config from the environment | Partly | Settings: yes, one file. State on its own disk: yes by design, it is a local tool with a data folder. Logs: run logs are written as files in the data folder, not to standard output |
| B2 Type escapes counted | Pass | 2, both in `src/store.ts`. This is the first count |
| B4 Input validated at the door | Partly | A schema and a column map are validated with a reason for each refusal; the web routes refuse bad JSON and oversize files. There is not one malformed-input test per route |
| B6 Errors in plain words | Partly | Each known model error and file error has its sentence and a test. A vendor error passes on the first 200 characters of the vendor's own message, which can name a model |
| C1 Clean clone, one command | Partly | CI does it from a clean clone with no key. "No network" is not proven: nothing stops a test from reaching out, though none does |
| C3 Outcome tests per flow | Partly | Tests assert on stored rows, not on calls. The flows named in the README are not yet mapped to their tests one by one |
| C4 Tests can fail | Pass (three breaks) | Three deliberate breaks, each failed a test. No mutation score |
| C5 Made-up fixtures | Partly | Every fixture was written as made-up data. The real-name sweep is the owner's and has not been run |
| C6 Stand-in is not the only proof | **Fail** | It is the only proof of the model flow. Five tests (`test/vendor.test.ts`) now drive the vendor's real client over a pretend network: what is sent and in what order, a whole answer, a refusal, a cut-off answer, a failed delete, a hung call. That exercises this code, not the model, and no pretend answer contains a file written by a sandbox |
| C7 Two-account isolation | Does not apply | No accounts. A limit; see "Worst first" |
| D1 "Working" written down | Partly | `docs/EVAL.md` defines the five outcomes for a value. No `evals/README.md` with criteria per task |
| D2 Eval set graded on the end state | **Fail for the model** | 51 made-up documents with known right values, graded on stored values. Run only with the stand-in and with column maps. No real-model run, so no pass rate and no cost |
| D3 Bugs become regression cases | Does not apply yet | No users, so no reported bugs. Bugs found while building each have a test |
| D4 What must not happen | Partly | 12 trap documents; the scorer counts invented values. Never run against a real model |
| D7 Tools designed like prompts | Partly | One tool, the vendor's. The prompt is tested for what it must say, which shows the words are there and not that a model follows them |
| E1 Answers from a read, with source | Pass | Every value carries its file, page, cell or box, and words as printed; tested |
| E2 Missing is "not stated" | Pass on what runs | Tested with column maps and in the golden set. Unproven for a real model |
| E3 A failed read is reported as failed | Pass on what runs | Failed pages and failed reads are flagged and store nothing; tested |
| E4 Nothing invented | Partly | The scorer counts invented values and the column-map scorecard shows none. Unproven for a real model |
| E5 Model output is untrusted | Partly | The model's program runs only in the vendor's sandbox. Its rows are checked field by field before storing; SQL is parameterised; the page sets text, not markup. There is no hostile-output test per place |
| F1 File text is data, not instructions | Partly | The file goes to the sandbox as a file, not into the instruction, and both instructions (for a document and for a single page) say the file's text is data, not instructions. No eval case with a hidden instruction has run against a real model |
| F2 Least power, tools rated | Does not apply | One vendor tool, no tools of Reader's own |
| F6 Model-written queries read-only | Does not apply | The model writes no query |
| F7 Secrets not reachable by asking | Not run | No eval case. The key is never placed in a prompt |
| G1, G2 Isolation by the database | Does not apply | No accounts. A limit |
| H1 No secret in code or history | Not run | `gitleaks` not run. `scripts/scan.sh` runs on every commit |
| H4 No real names | Not run | The owner's sweep. No lane that builds may hold the list |
| I1 No serious vulnerability | Pass | No high or critical. Two moderate (`uuid` through `exceljs`), listed in `KNOWN_ISSUES.md` |
| I2 Licences compatible, list published | Partly | `npm run licences` passes but for `buffers@0.1.1`, which states no licence. No `THIRD_PARTY_NOTICES` |
| J3 Cost and latency published | Partly | `docs/PERFORMANCE.md` has dated figures for reads with no model. None with a model |
| J5 Health endpoint, stuck call times out | Partly | `GET /health` on the web screen answers 200 with a count, or 503 with the reason when the store cannot be read; tested both ways. A hung model call is given up after the set time with a sentence that says so; tested through the vendor's real client over a pretend network. Writing that test found the call failing with only "the read was stopped" (fixed). Not met: logs are plain lines, not structured |
| K2 Upgrading documented | Partly | `UPGRADING.md` says what is promised, what is tested and what to do. The upgrade test (K1) opens an old store; it does not walk the document's steps, and there is no release to upgrade from |
| K5 Rollback | Does not apply | Nothing is deployed |
| L1 Every README claim has a proof | Partly | `quality/CLAIMS.md` gives every bullet of the README its proof, and `scripts/check-claims.mjs` fails in CI when a bullet has no row or a named test is gone. Of 42 bullets, 26 rest on tests and 5 are marked unproven (what the real model does, and uses nobody has run). The running prose between bullets is not covered |
| L2 README promises nothing unbuilt | Partly | Reworded in this audit: the parser step, the time a first read takes, what the vendor keeps, and the fingerprint (which the README had described wrongly). The README still describes the model flow, which is built and not run |
| L3 Quick start from a clean machine | Pass | CI removes what it installed and runs `sh setup.sh`, the documented quick start, in the `node:22` image with no key, then checks that the demo wrote its store |
| L4 Settings documented | Pass | A check in CI; it found three undocumented settings |
| L5 Links work | Partly | Every link from one of the repository's Markdown files to another file in it is checked in CI (`scripts/check-paths.mjs`). The 53 links to the web are not fetched: `lychee` has not been run |
| L6 Standard files | Partly | All five files are there now. No maintainer is named and no contact address is written, in `SECURITY.md` or in `CODE_OF_CONDUCT.md`: the owner's step before publishing |
| M1 Accessibility | Not run | |

## Level 3, looked at early

| Check | Verdict | What was found |
|---|---|---|
| A8 Reviewable files | Partly | `src/store.ts` was 1,373 lines and is 733 since it was split (`src/store/save.ts` 384, `src/store/corrections.ts` 328, `src/store/forget.ts` 68); next are `cli.ts` and `mapread.ts`, about 600 and 520. One function, `projection`, is about 240 lines |
| I8 Dependencies kept current, actions pinned | Partly | The workflow uses no action. The image is named by tag. No update tool is configured |

## What was fixed because of this audit

In commit order, each with its test: readings deleted on a re-read are now kept and marked (`c41d60e`); a locked PDF known by a word in an error message, the default model id in two places, three undocumented settings (`e166459`); an unsaid text encoding, three empty catches in the web page (`abe0b9f`); a cut-off model message taken as whole, fields dropped from a listing without a word (`e4e748f`).

## Order of work from here

1. Done since the audit began: `quality/CLAIMS.md` and its check. Still open: the README's prose between bullets.
2. Done since the audit began: `ARCHITECTURE.md`, `UPGRADING.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`.
3. Done since the audit began: `src/store.ts` split behind the same boundary. Still open: the 240-line `projection` function.
4. Done since the audit began: a health endpoint, and a test that a stuck call ends with a clear sentence.
5. Run an accessibility checker and fetch the links to the web; record the results (M1, L5). `knip` and the check of links inside the repository are done and in CI.
6. Done since the audit began: a request id on corrections; CI runs `setup.sh` from nothing. Also done: who took a correction back.
7. Owner's steps, which no build lane can do: a key for this project and the first recorded real-model run (C6, D2, and every "unproven for a real model" above); the real-name sweep (H4); `gitleaks` before any publishing (H1).
