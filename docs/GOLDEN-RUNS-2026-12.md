# The paid golden runs of 2026-12-03 and 2026-12-04

The desk ran all 51 golden documents on `claude-opus-5-5` several times. Each run wrote over the last one's scorecard and log of the same day. So two logs survive (`docs/runs/real-eval-2026-12-03.log` and `-12-04.log`, kept on the machine and not in git), with one scorecard, the last (`eval/scorecards/real-claude-opus-5-5.*`). Every answer of every run survives, kept in `eval/recordings` (an earlier answer is saved as `sandbox-earlier-<n>.json`). Everything below was found from those, with no call.

## What the two logs say

| Run | Read | Failed or held | Right | Kept raw | Wrong | Missed | Invented |
|---|---|---|---|---|---|---|---|
| 2026-12-03, the last of the day | 46 | 4 (inv-03 held; inv-04, inv-05, inv-06 failed) | 1,956 | 22 | 1 | 150 | 0 |
| 2026-12-04 | 30 | 19 (15 failed, 4 held) | 1,213 | 14 | 6 | 778 | 0 |

## Why documents were lost

In the 12-04 run, 15 documents in a row (eq-09 to inv-10) failed the same way. Each time the model's stream went silent for 300 seconds after 25 to 79 events and 33 to 159 tokens written, and the read was given up as stuck. The four held between them had no round back in 12 minutes. The same documents were read well the day before and earlier the same day.

A run of failures this long, at the very start of each call, points to a fault on the vendor's side during that hour, not to the documents. **That is an inference from the pattern; Reader cannot see the vendor's side.** The 12-03 failures, three invoices in a row, look the same.

**Reader's own fault:** a run dropped every document whose read failed, and the scorecard counted all their values as missed. Each was read once.

**Fixed.** `reader eval --retry-failed <n>` reads every failed or held document again, a minute after the pass. `scripts/real-model-eval.sh` now asks for two more tries. The scorecard says which documents were read more than once and how each ended, and counts the cost of every attempt. Tested with a model that fails twice and then answers (`test/eval.test.ts`).

## The invented value

One answer of all those recorded has an invented value. An answer for ex-01, saved as `sandbox-earlier-5.json`, put the printed word "Shims", which is not one of the listed categories, under the catch-all "other". The key keeps "Shims" as printed, with no category. Every other answer for ex-01 kept the word. **Fixed in the instruction only:** a printed word that is not on the list is never put under a catch-all such as "other". Whether that holds is known only after the next paid run.

## What the recordings show about the fixes of 2026-11-30

- **ex-03, categories worked out from items' names:** all 14 answers recorded since the instruction was changed have no invented category. The 6 of 2026-11-30 came before the change. This is one document read 14 times, and it is evidence for the fix, not proof.
- **ex-03, the description:** still counted wrong in every answer. The open question about its key is in `docs/GOLDEN-RUN-2026-11-30.md`.
- **pl-02:** six answers keep the printed section headings ("RANGE A") as the category's words, where the key has no category. The scorer counts that as wrong; no value is invented. It is a choice between keeping printed words and keeping none, and it is the owner's to settle in the key.
- **eq-06:** the ten shortened measures, recorded before the schema change, are still wrong. Answers made since then have not been scored apart from the others yet.

## The retest of 2026-12-04, after the fix

`eval/scorecards/real-claude-opus-5-5-2026-12-04T1919.md`, as measured: **2,120 right, 22 kept as printed, 7 wrong, 6 missed, 0 invented.** 49 documents read, the other 2 refused as they should be. About $9.67, and that is short. The score is left as it is; no answer key was changed.

**The retest does not prove the dropped-document fix.** No document failed, so `--retry-failed` had nothing to read again. It is proven by its test only. One document (trap-10) made a second call inside its own read, after a first that ended before it reported its use.

| Document | Faults | What happened |
|---|---|---|
| pl-02 | 6 wrong | "RANGE A" and "RANGE B" kept as the category's words, with no value. The key has no category. The open question below |
| ex-03 | 1 wrong | The description put together from a sentence. The open question in `docs/GOLDEN-RUN-2026-11-30.md` |
| pl-08 | 6 missed | **New.** The list prints bare figures ("0.05"), with no currency and no unit anywhere. The model gave no unit, so the figure was kept as printed with no value. The key expects the value |

**What pl-08 hides.** Replaying all 16 recorded answers for it (free): in 12 the model supplied "US dollars each", which the page does not print, and the score counted it right. In 4, this one included, it supplied nothing and was marked down. So the same document could be read either way, and **the score did not check units**. Every other price list in the set that can be read prints a currency.

**Units are now scored** (`docs/EVAL.md`, the rule committed before anything was scored by it), apart from the five outcomes. Replayed, so already seen and not a fresh score: the retest's answers give 82 units right, 0 wrong, 0 invented, and the same five outcomes as measured. The 12 earlier pl-08 answers that had passed as perfect show 6 invented units each.

**Changed, in the instruction only:** the unit is what the document prints (a sign, a heading or a note), and is never supplied because the field has one. A bare price is then kept as printed, with a flag, every time. Whether the model follows it is not known until a paid run. A user who knows the unit can say it in a column map.

**Open, for the owner: three answer keys.** pl-08's key says 0.05 is a value. Trap 3 of the same set says a figure with no unit is not one. pl-02's and ex-03's questions are as before. The recommendation is to settle all three before the next paid run, so that the rule is written first.

## Cost

Each run's model use is on its scorecard and in its log. The last scorecard says what the 12-04 run used. Because the scorecards of the other runs were written over, their totals are not on file. The vendor's usage page has the true total.

## What would change the result

- **Re-run only the documents that failed on 12-04,** with the new retries. That is 19 documents, at about $0.19 each by the 11-30 average: about $3.60. A run that hits the same vendor fault spends little: the failed calls of 12-04 wrote almost nothing.
- **Keep every run's scorecard.** The eval writes to one name, so each run replaced the last. Name each run (`--name real-<date>-<n>`) to keep them all.
