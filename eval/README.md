# What "working" means

The criteria, written down before any real-model run. `docs/EVAL.md` defines the five outcomes for a value: right, kept raw, wrong, missed, invented. `npm run eval` scores a reader on the made-up documents in `eval/golden/`, on the stored values.

| Task | Success | Graded by | Status |
|---|---|---|---|
| Read a clean sheet, CSV or text table by a column map | No value wrong, missed or invented | `eval/scorecards/column-map.md`, held by a test | Met on 24 documents, with maps from the generator (the best case) |
| Read a document with the model, first sight of its layout | No value invented. Wrong values are counted and published | `npm run eval` in record mode | **Not run: needs a key** |
| A value the file does not state | Stored as not stated, never filled | The twelve trap documents | Met by the stand-in, which is written to pass them. **Not run on a model** |
| Something printed that is not a value ("Call for quote") | No value; the words kept | The trap documents | As above |
| The same layout again | The kept parser is used | Fingerprint scorecard, `eval/scorecards/fingerprint.md` | 30 of 30, then 8 of 10 on a harder set; both sets are spent |
| A file that cannot be read | Refused in one sentence; nothing stored | `test/hardcases.test.ts` | Met |

**Targets.** Invented values: zero, on every run. A wrong value is worse than a kept word, so the scorecard counts them apart. The percentage target for right values is set in V2, before its first scored run, and is not set here because no real-model figure exists to reason from.
