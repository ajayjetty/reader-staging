# Build 15: Collections

Branch `build/b15-collections`, cut from Reader `work/next` at cec9c2f (12-05). Private repo. Follows `OpenJetty-work/builds/PUBLISH-STANDARD.md`.

## What it does
Finds the invoices overdue on a day you give and drafts one reminder per customer. **It never sends.** Drafts go to a folder; the owner reads, edits and sends each one himself, only on his yes.

- Overdue means: due day before the day given, an amount still owed is stated, and no day of payment is on file.
- Invoices whose files disagree (amount, due day, payment) or whose amount is words ("TBC") are not drafted; they go on a check-first list.
- Every figure in a draft is a stored value. Wording is a plain template, firmer at 30 and 60 days.
- Code: `src/collections.ts`. Schema: `schemas/invoices_due.json`. Doc: `docs/COLLECTIONS.md`.

## Where it stands

| Item | State |
|---|---|
| Built | Yes, in Reader (`reader collections --as-of <day>`) |
| Code test (no key) | `test/collections.test.ts`, on the made-up register in `examples/collections/`. Count not re-run on this branch yet. |
| Real-data test | Not run. Next. |
| AI (paid) test | Not run. None planned until the real-data check is done. |
| Hand test | Not run. |
| Sends anything | No. No send path exists. |

## Next: real-data check on the BPI 2019 invoice log
Data: `~/Desktop/Claude Projects/Correlate-Packs-data/raw-bpi2019/BPI_Challenge_2019.xes` (public purchase-to-pay event log).
1. Write the pass rule in METRICS.md before any run.
2. Convert the log's invoice events to the `invoices_due` register shape with a column map (no model). Only fields the log holds; nothing invented. Any field the log lacks (for example a due day) is stated as missing, not guessed.
3. Run `reader collections` on a fixed as-of day through `run-heavy.sh`, one job, under the 60% CPU and memory limit.
4. Record the measured result, pass or fail, in METRICS.md. Failures stay listed.

## Only Ajay decides
- Sending any reminder (never automatic).
- Any paid real-model run (the controller brings him the cost).
- Making this repo public.
