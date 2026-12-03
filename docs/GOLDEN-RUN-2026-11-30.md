# The first paid golden run, traced

On 2026-11-30 (UTC) `claude-opus-5-5` read 26 of the 51 golden documents (24 by a call, 2 refused without one). The other 25 were not read, because the run's own spending limit was reached. The scorecard as first measured is `eval/scorecards/real-claude-opus-5-5.md` and is left as it was. Below, every invented value, missed value, wrong value and failed document, by cause. All of it was done from the saved answers, with no call. Those answers are kept as they were in `eval/recordings-2026-11-30`.

**No read reached its own spending cap.**

## Causes

| Cause | Kind | Documents | Missed | Invented | Wrong |
|---|---|---|---|---|---|
| The key field `measure` was shortened: "Discharge pressure" for the printed "Discharge pressure (bar)" | Product, and then multiplied by the scorer | eq-01, eq-06, eq-09, eq-10 (28 rows) | 209 | 207 | 0 |
| The connection was lost early (44 to 110 tokens written), and the read failed with the one word "terminated" | Product | eq-03, eq-05, eq-08 | 120 | 0 | 0 |
| A category was worked out from the item's own name ("bolt" gave "fastener"); the survey states none | **The model, against the instruction** | ex-03 (6 values) | 0 | 6 | 0 |
| A printed dash kept beside no value was counted wrong | Scorer | ex-01 | 0 | 0 | 2 |
| A description put together from a sentence | The model, or the answer key: see below | ex-03 | 0 | 0 | 1 |
| **All** | | | **329** | **213** | **3** |

A fault that flattered: a row that was not read, and a document that failed, earned "right" for every field the file leaves unstated. **76 of the 909 "right" were that** (33 from the failed documents, 43 from the mismatched rows).

## What was fixed, each with a test that failed first (`test/goldenrun.test.ts`)

- **`verbatim` on a text field:** the value is the printed words, whole. The measure of `equipment_readings` uses it. Seven documents of one schema gave one measure two different keys, so in real use a series would have split in two. This changes the key of that starter schema.
- **Lost connection:** said in plain words, and tried again within `READER_MAX_RETRIES` and the cap. What the lost try used is counted, and the read says it happened. The run had retries set to 1, but they covered only failures before the stream began.
- **Scorer:** no credit for rows not read. A mark with no letter or digit beside no value is not stated. A row that matches the key in everything but one key field is one wrong value. The rule is strict (one key field, three quarters of the other stated values, no second candidate) and the count by whole keys is printed beside it.
- **Category:** the instruction now says a list value must be stated by the document itself, and a list value resting on part of another field's words is flagged. **This cannot change the recorded answers: the six invented values are still invented.** Whether the instruction helps is not known until a paid run.
- **Recordings:** the run wrote over the three earlier paid answers. They are restored in `eval/recordings-first`, and recording now keeps an earlier answer.

## Re-scored by replay: ALREADY SEEN

The code and a schema were changed after looking at these answers, so this is a check of the fixes and **not a score of Reader**. 23 documents: the 21 recorded and the 2 refusals. The three lost documents have no recording and are left out, so the totals are not comparable with the first card's.

| | Right | Kept raw | Wrong | Missed | Invented |
|---|---|---|---|---|---|
| As first measured, 26 documents | 909 | 4 | 3 | 329 | 213 |
| The 23 replayable, no credit for unread rows, dashes as blanks, whole-key matching | 835 | 4 | 1 | 209 | 213 |
| The same, near rows matched | 1,057 | 6 | 29 | 0 | 6 |
| The same, with `verbatim` | 1,075 | 6 | 11 | 0 | 6 |
| With `verbatim`, whole-key matching | 995 | 6 | 1 | 84 | 90 |

What is left: ten `measure` values in eq-06, where the model gave the bare shortened words and no printed words beside them, so nothing can be restored; and ex-03's seven.

## Is an answer key wrong?

No key was changed. One is open to question: ex-03 expects the description "Lock nut M8, nylon insert". The survey's second page prints a sentence, "They can supply the lock nut BW-1005 (M8, nylon insert) at nine cents each". Neither the key's words nor the model's "lock nut (M8, nylon insert)" are printed in one piece. The owner's call.

## What re-runs would cost (estimates; none was run)

The 21 completed reads cost about $0.189 each on average ($0.112 to $0.279), at prices listed on 2026-11-03. The three lost reads recorded about $0.07, and that is short.

| Re-run | Calls | Expected | If each cost the dearest seen |
|---|---|---|---|
| The three lost documents | 3 | $0.57 | $0.84 |
| The five whose fix needs a fresh answer to prove (eq-01, eq-06, eq-09, eq-10, ex-03) | 5 | $0.95 | $1.40 |
| The 25 not read | 25 | $4.73 | $6.98 |
| The whole set that makes a call | 49 | $9.27 | $13.67 |

The price lists and traps were not read, so their cost is assumed, not measured. A fair score needs documents this work has not seen: the 25 unread ones first.
