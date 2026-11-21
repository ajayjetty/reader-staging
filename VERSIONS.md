# Versions

Reader moves version by version. Each version solves the user's problem further than the one before, and each has an exit gate that is passed or failed, never "mostly".

## The rules

1. **One version at a time.** No task of a later version is worked on until the current version's gate has passed.
2. **A gate is pass or fail.** Every item below is a yes or a no with its proof in `quality/EVIDENCE.md` or a run log. One no fails the gate.
3. **A passed version is tagged in git** (`v1`, `v2`, `v3`, `v4`). No tag, not passed.
4. **Ticks outside the current version do not count.** Work built before its version came is marked "Early: re-verify at V2" (or V3) in `TASKS.md`. The code stays. When that version starts, each early task is proved again against that version's gate before its tick counts.
5. **Nothing is skipped in silence.** An item that needs the owner, or a model key, is a gate item with a name on it. The gate stays failed until it is done.
6. **The levels are those of the OpenJetty quality standard** (`~/Desktop/Claude Projects/OpenJetty-plan/QUALITY.md`): level 1 private build, level 2 public release, level 3 enterprise ready. Where Reader stands on every check: `QUALITY-AUDIT.md`.

`node scripts/versions.mjs` prints progress by version from `TASKS.md` and fails if a tick outside the current version has no "Early" mark. `STATUS.md` shows its output at the top.

## Where things stand (2026-11-21)

**V1 is the current version. Its gate is failed.** 10 of its 17 tasks are done. The other 7 all wait for one thing: a model key on file for this project, which is the owner's to give. 59 ticks sit in V2 and V3, built early; they do not count.

No version has passed, so there is no tag.

---

## V1: the first real read (December 2026)

**The user's problem.** "I have a messy file. Will this actually read it, what will it cost me, and can I trust what it tells me?" Today nobody can answer that for a PDF, because the real model has never read one through this code.

**After V1 a user can:** run one command with their own key and get typed rows from a PDF or a sheet, each value with its unit, basis, printed words, page and file; see what would be sent before spending anything; see what each read cost and how long it took, from measured figures; read a sheet with no key at all; and rely on the published limits, because every claim in the README has a proof. It is fit to be made public.

**Tasks:** 001 to 017.

| | Tasks | Waits for |
|---|---|---|
| Done | 001 to 007, 013 to 015 | |
| Open | 008 to 011 (read the example files with the real model, fix what breaks) | a key |
| Open | 012 (three of the owner's own files, judged by him) | a key, and the owner |
| Open | 016, 017 (write up what happened; put measured figures in the README) | the runs above |

**Exit gate: QUALITY.md level 2, public release.** All of these, each a yes:

1. Tasks 001 to 017 ticked, each with its proof (`EVIDENCE.md`).
2. Every level 1 check passes, or does not apply for a written reason. Today 4 are only partly met:

   | Check | What is missing | Who |
   |---|---|---|
   | B3 typed stored values | The readings hold their cells as JSON in a text column | build lane |
   | J1 audit log | "Who" is a typed name with no account behind it. Accounts are V3 work, so this needs the owner's ruling: accept for V1 with the limit published, or not | owner |
   | K3 nothing deletes | `reader forget` erases for good. Same: the owner's ruling, since an erase that cannot be undone is what privacy asks for | owner |
   | M4 web and phone | Checked by hand once; needs a check that can be run again | build lane |

3. Every level 2 check passes, or does not apply for a written reason. Today 10 pass, 7 do not apply, and 26 do not pass:

   | Checks | What is missing | Who |
   |---|---|---|
   | C6, D2 | A recorded real-model run of the eval set, with its pass rate and cost | a key |
   | D4, E4, F1, F7, D7, J3 | The trap cases, the hidden-instruction case, the "ask for the secret" case, and the cost and time figures, each run against the real model | a key |
   | H4 | The real-name sweep over code, history and docs | owner |
   | H1 | `gitleaks` over the repository and its history (not installed on this machine) | owner, or the build lane once the tool is there |
   | L6 | A named maintainer and a contact address in `SECURITY.md` and `CODE_OF_CONDUCT.md` | owner |
   | C5 | Fixtures are made up by construction; the sweep (H4) is what proves it | owner |
   | A7, B4, B6, C1, C3, D1, E5, I2, J5, K2, L1, L2, L5, M1 | Each is partly met; `QUALITY-AUDIT.md` says exactly what is missing for each (a malformed-input test per route, structured logs, a notices file, the README's prose mapped to proofs, links to the web fetched, an accessibility check, and so on) | build lane |

4. CI green on the commit that is tagged.
5. The owner's yes to publish. The name "Reader" is a working name and is his to settle. Publishing, and making the repository public, are his alone.

**What the build lane does now, in order:** the "build lane" rows of the two tables above, worst first. Nothing else. When they are done and the key has not come, the build lane stops and says so; it does not start V2.

---

## V2: accuracy you can measure, on spreadsheets and PDFs (January to March 2027)

**The user's problem.** "It read my file. How often is it right, on files like mine?" A single good read proves little. The user needs a number they can check, and they need the two kinds of file they actually have, spreadsheets and PDFs, read properly in their hard forms.

**After V2 a user can:** run one command and get a scorecard (values right, kept as printed, wrong, missed, invented) for the real model on a published set of made-up documents; see that a change which lowers the score cannot be merged; read workbooks as they really are (many sheets, merged cells, formulas, hidden rows, large files, old `.xls`); click a PDF value and see it boxed on a picture of its page; and read a scan through an OCR step.

**Tasks:** 018 to 068 (January 018 to 034, February 035 to 051, March 052 to 068).

34 of these 51 are ticked early, proved only with the stand-in model or with column maps. Each is proved again at V2. Open and never built: 026, 030 to 034, 035, 036, 046 (partly), 056 (partly), 057, 059 to 062, 067, 068. Tasks 035 and 036 (a reader for old `.xls`) need the owner's decision: the one on the registry has two open high-severity advisories.

**Exit gate: QUALITY.md level 2, held, with the accuracy checks proved on the real model.**

1. Tasks 018 to 068 ticked, the early ones re-verified.
2. Level 2 still holds in full, re-run at the tagged commit (not carried over from V1).
3. D2: a scorecard from the real model over the whole golden set, with its cost, committed. D3: every defect found since V1 is a case in the set. D4: every trap case run, with a grader.
4. D5 (a level 3 check, taken early because it is this version's point): scores are stored release to release, and a drop fails the release check.
5. J3: `docs/PERFORMANCE.md` has dated figures for time and cost per read, with the model, from recorded runs.
6. The spreadsheet and PDF scores meet targets that are written down before the first V2 run, not after.
7. CI green; the owner's yes to release.

---

## V3: a person in the loop, at volume, under control (April to August 2027)

**The user's problem.** "This is now part of how we work." The same reports come every month; a person has to be able to put a value right and have that stick; the files are many; the company will not send them to one vendor on one laptop with no sign-in.

**After V3 a user can:** work a review queue (confirm, correct, reject) and trust that a correction outlasts every re-read; get the same monthly report as one typed table over time, ready for analysis; choose the model, a second vendor's or a local one, and run a known layout with no model call at all; leave a folder of a thousand files to be read unattended and resumed after a stop; and put Reader behind sign-in, roles, an audit log of who read and changed what, encryption, retention and redaction.

**Tasks:** 069 to 152 (April 069 to 085, May 086 to 102, June 103 to 119, July 120 to 136, August 137 to 152).

25 of these 84 are ticked early (corrections, the series, a watched folder, forget, backup). Each is proved again at V3. June and August are untouched.

**Exit gate: QUALITY.md level 2, held, plus the level 3 checks this version's work makes real.**

1. Tasks 069 to 152 ticked, the early ones re-verified.
2. Level 2 still holds in full, re-run at the tagged commit.
3. Accounts now exist, so the checks that did not apply before now do, and must pass: C7, G1, G2 (isolation enforced by the database, on by default, proved with two accounts), and at level 3 G3, G4.
4. Level 3: H3 (stored tokens encrypted), H5 (logs carry no secrets), H6 (export and erase, every copy), K4 (a dated restore drill), J6 (traces to a standard collector), F8 where a connector exists.
5. J1 and K3 pass outright: "who" is a signed-in account, and erasing is a logged, permitted act.
6. The eval scorecard is published per model, side by side; none is below the V2 score without that being stated.
7. A security review by someone other than the author, with the findings published (task list, August).
8. CI green; the owner's yes to release.

---

## V4: where files live, schemas for real work, 1.0 (September to November 2027)

**The user's problem.** "It should fit where my files already are and what my documents already look like, and I should be able to depend on it." Files live in inboxes and buckets, rows are wanted in a warehouse, the common documents should not need a schema written from nothing, and an interface that changes under you is not one you can build on.

**After V4 a user can:** read from a folder, an inbox or object storage and send rows to a warehouse or a webhook; use Reader from Python or from an AI assistant; start from a library of schemas for common documents, each proven; change a schema and have the stored rows migrated; and build on a frozen, documented 1.0 with a public benchmark anyone can re-run.

**Tasks:** 153 to 200 (September 153 to 168, October 169 to 184, November 185 to 200). None is started.

**Exit gate: QUALITY.md level 3, enterprise ready, in full.**

1. Tasks 153 to 200 ticked.
2. Every check of the standard passes, or does not apply for a written reason: all of level 1, level 2 and level 3, re-run at the tagged commit.
3. Among them, the ones only a release can prove: I4 (an SBOM with the release), I5 (signed artefacts with provenance), I6 and I7 (the OpenSSF scorecard and badge), D6 (graders checked against a person), M2 and M3 (keyboard and contrast).
4. The benchmark and its made-up data set are published and re-runnable by a stranger from a clean machine.
5. Every known issue is fixed or stated.
6. The owner's yes. 1.0 is published under it and under nothing else.
