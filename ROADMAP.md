# Roadmap: December 2026 to November 2027

**The months below are grouped into four versions, each with an exit gate: see `VERSIONS.md`. Work does not move to a later version until the current one's gate has passed.**

**Everything here is a target, not a promise.** The owner changes this file as he goes. Each month has a theme, what a user will be able to see, and the proof that counts as done. A month is done when its proof exists in the repository, not when its code is written. The 200 tasks that get there are in `TASKS.md`; the reasons for the order are in `docs/STATE-OF-THE-ART.md`.

The aim for the year: the most complete open-source way to turn messy business files into typed, checkable rows, where every value can be traced to the words on the page, and where the same report read month after month becomes a data set you can analyse.

One fact shapes the whole plan: **as of today Reader has never read a file with a real model.** Month 1 exists to change that, and nothing later should be believed until it has.

| Month | Theme | A user can see | Proof for "done" |
|---|---|---|---|
| **Dec 2026** | The first real read | The example files and three files of their own read by the real model, with the time and the cost of each read printed | A dated run log in `docs/runs/` from a live key; `KNOWN_ISSUES.md` item 1 rewritten with what happened; time and cost per read recorded by the tool itself |
| **Jan 2027** | Accuracy you can measure | `npm run eval` prints a scorecard: values right, wrong, missed, and wrongly filled, per layout | A golden set of at least 30 made-up documents with answer keys; a scorecard file committed for each release; a rule that no change merges if the score drops |
| **Feb 2027** | Spreadsheets done right | Old `.xls`, many sheets, merged cells, formulas, hidden rows and very large sheets read correctly; a clean sheet read with no model at all | Golden-set spreadsheets scoring at the month's target; a "no model" path proven on clean tables; a large-sheet test |
| **Mar 2027** | PDFs done right | Click a value and see it boxed on a picture of the page; scans read through an OCR plug-in; hard tables | Bounding boxes stored for PDF values; page images in the web screen; an optional OCR step with a made-up scanned set scored in the eval |
| **Apr 2027** | A person in the loop | A review queue: confirm, correct or reject a value; a correction is kept as the user's own word and wins over every file; calibrated confidence | Corrections stored with who and when; a correction survives a re-read; confidence only shown if the eval shows it means something |
| **May 2027** | Repeated reports become data | The same report read each month comes out as one typed table over time (one row per item per date), as Parquet, ready for pandas, Polars, DuckDB and panel regression | A made-up 12-month series read end to end; a worked notebook that runs a panel model on it; missing waves and schema changes reported |
| **Jun 2027** | Any model, or none online | A second model vendor; a local model; kept parsers run on your own machine in a locked-down sandbox, so a known layout costs no model call | The eval run under each provider, scores published side by side; a parser sandbox with a written threat model and tests that try to break out |
| **Jul 2027** | Volume | A folder of a thousand files read unattended, resumable, with a progress view; Postgres as a store | A soak test on made-up files with the numbers recorded; a crash-and-resume test; Postgres passing the same store tests |
| **Aug 2027** | Controls an enterprise needs | Sign-in, roles, an audit log of who read and changed what, encryption at rest, retention, redaction of personal data before a file leaves | Tests for each control; a deployment guide; a security review by someone other than the author, with findings published |
| **Sep 2027** | Where files live | Read from a watched folder, an email inbox, object storage; send rows to a warehouse or a webhook; a Python client; an MCP server so an AI assistant can use Reader | Each connector with a test against a local stand-in service; the Python client on a test index |
| **Oct 2027** | Schemas for real work | A library of 20 schemas for common documents, each proven on made-up files; a schema designer in the web screen; schema versions and migrations | Each schema has example files and an eval score; a schema change with stored rows migrated in a test |
| **Nov 2027** | 1.0 | A stable, documented release with a public benchmark anyone can re-run | Published under the owner's yes only: API frozen, docs site, upgrade guide, the benchmark and its made-up data set released, all known issues either fixed or stated |

## What is deliberately not on this roadmap

- A hosted service run by us. The tool is the product; hosting is a separate decision.
- Training our own models.
- Guessing. No feature that fills a value the file does not state will be built, in any month.

## How the months depend on each other

Month 1 gates everything. Month 2's eval is the proof instrument for months 3, 4, 7 and 11. Month 5 (review) needs month 4's boxes to be pleasant. Month 6 needs nothing but month 1 and can move earlier if the owner wants the analysis story sooner. Months 8 to 10 can be reordered freely.
