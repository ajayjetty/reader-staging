# Changelog

What changed, for a person who uses Reader. Newest first. Reader has had no release; everything below is on the way to the first one, version 0.1.0. The full record is the git history.

## Not released yet

### Changed in a way you may notice

- `reader collections` checked on a public log of 93,445 real invoice rows (BPI 2019): every overdue invoice found, every figure equal to the log, no due day invented. See `METRICS.md`; rerun from `eval/collections-bpi2019/`.

- The starter schema `equipment_readings` stores `measure` exactly as printed, its unit words included. New reads may have a different key from rows read before.

- `mapModel` is no longer exported. `readByMap`, or a read with a `map`, does the same.
- A read by column map of more than 10,000 rows takes its `rows` from the store when asked: ask before closing the reader.
- `sbom.cdx.json` lists every package Reader ships, in CycloneDX, with its licence and hash.
- `reader parsers` lists the programs the model wrote for each layout, and lets you read, approve and set them aside.
- `READER_OFFLINE=1` connects to nothing but this machine. `SECURITY.md` lists all that leaves it.
- The model is told never to supply a unit the document does not print. A bare figure is kept as printed.

- `reader forget` now sets a file aside, and `reader unforget` brings it back. **Its data stays on disk until you use `--erase --yes`.**
- A column map must name the words for yes and no; a map that does not is refused.
- An export format that is not csv or json is refused.

- Reading a file again keeps its earlier readings, marked as superseded, where before they were deleted. What you query is the same. See `UPGRADING.md`.
- No second model is tried when the first one refuses or fails. Which model reads a file is your choice; a refusal is reported as a refusal.
- `READER_EFFORT` set to a word that is not one of the five efforts is refused, where before it was passed to the vendor.
- A comment longer than 2,000 characters is refused with its length, where before it was cut.
- A text file that is not UTF-8 is still read as Windows-1252, and the read now says so.
- `reader runs` prints each run's time and model use. `reader rows` names the fields it did not print.

### Fixed

- After more than 5,000 blank rows in a sheet, a value named the wrong cell.
- A golden run dropped every document whose read failed. `reader eval --retry-failed <n>` reads them again, and the scorecard counts every attempt.

- A connection lost part way failed the read with the word "terminated". It is tried again within the retries set, and said.
- The scorer gave credit for rows that were not read, and counted one shortened key as a whole row missed and invented.
- Recording a file again wrote over the earlier paid answer.

- Reading slowed as the store grew, because lookups made once per file searched whole tables. They use indexes now.

- A read by column map said `Writing a parser for this layout`. It now says `Reading by the column map (no model)`.

- Page reads were not limited to what was left of the spending cap, a cut-off page answer did not count toward it, and a call the cap could not pay for was still sent. All three now count.
- A value a person chose from one file kept showing after that file was forgotten or erased. The choice now lapses with the file.
- A read held for review reported a cost of nothing to its caller.
- After the demo, `conflicts`, `rows` and the web screen looked at an empty store without saying so.

- A read's spending cap fired only when the vendor reported the call's use at its end, which threw away a finished answer and could overshoot. It now looks ahead and ends the call before the step that would pass the cap, and a finished answer is kept.
- The sandbox loop paid full price to re-read the conversation at each step. The request now asks for caching.

- A model call left pending with nothing holding the process open ended the process with no reason. The call is now watched until it answers or is given up, with its stage and usage on the run.

- A read whose process was stopped stayed marked running forever, with no error. It now ends marked failed with why, and a failed read keeps the usage reported so far.

- A model call that hung was given up with only "the read was stopped". It now says the connection said nothing for the set time, and names the setting.

- A model message cut off at its size limit was taken as a whole one. A page's answer cut between two lines would have passed as a page with fewer rows. It is now never used.
- A unit, a basis or a source's name longer than a set length was cut without a word. They are kept whole.
- A fillable PDF whose form fields could not be read was read as if it had none. The read now says so.
- A copy of a file that could not be deleted at the vendor was not mentioned. It is now a note on the read.
- A locked PDF was recognised by the word "password" in an error message; it is now recognised by the library's own error name.
- Two different files with one name could not be told apart. The second is kept under a numbered name.
- A very small file was refused as empty.

### Added

- The file reader toolkit: `docs/TOOLKIT.md` and three examples in `examples/toolkit/` that run with no key.

- `reader collections`: overdue invoices on a day you give, and a reminder drafted per customer. Nothing is sent. See `docs/COLLECTIONS.md`.

- `reader contract-check` and the starter schema `contract_terms`: the terms read from contracts that differ from your own rules, or from what most of your other contracts say. See `docs/CONTRACT-CHECK.md`.

- `reader clean`: a messy sheet or CSV made into clean typed columns, with a report of every change (row, column, before, after, why). Form only: words are never interpreted.

- `"verbatim": true` on a text field stores its printed words exactly.

- The web screen shows what changed between two dates. `GET /metrics` gives counts for a collector.

- `reader queue`: files queued on disk and read one at a time; a stop or a kill loses nothing. A model read that was cut off is read again only with `--again`, because it may already have cost something.
- The web screen and the README show every scorecard.

- `HAND-TEST.md`: five cases a person can run in about 15 minutes, each with its exact expected result.
- `scripts/real-model-eval.sh` and `reader eval --most-usd <n>`: the golden set read by the real model, with each case's cost on the scorecard and a stop once a total is reached.

- `reader read --dry-run --count` measures a request's tokens with the vendor's free counting call (needs a key).

- Documentation for someone starting from the README: a screenshot, configuration, an architecture diagram, a roadmap, a first-change guide, and issue and pull request templates.

- Reading sheets, CSVs, text tables and tables in Word files by a column map, with no model and no key.
- Workbooks as they are: several sheets, merged cells, formulas, hidden rows and sheets, shown number formats. A value from a sheet carries its cell.
- For a PDF: where each value sits on its page, a picture of the page with the value boxed, form fields, turned pages, a clear sentence for a locked or damaged file.
- Corrections by a person: correct, confirm, settle a disagreement by choosing a file, undo, notes, a report of what was changed. Each change records the request that asked for it (the report has a `request` column).
- Repeated reports as a series over time, with gaps reported and changes between two dates.
- A watched folder. Forget a file and everything read from it. Back up and restore.
- A dry run that shows what would be sent with no call; a cost estimate on every read; a spending cap; a doctor.
- A golden set of 51 made-up documents, a scorer with five outcomes, scorecards that tests hold to.
- A web screen on your own machine: drop files, see rows, click a value to see where it came from, correct it. `GET /health` says whether the store can be read.
- Checks that run on every push: boundaries, no word decisions, every catch and delete reviewed, settings documented, README claims proved. A CI workflow. An audit against the quality standard (`QUALITY-AUDIT.md`).

### Not done, and you should know

- The real model has read only two made-up PDFs through this code. See `KNOWN_ISSUES.md`, item 1.
