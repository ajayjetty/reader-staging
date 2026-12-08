# Collections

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
| Code test (no key) | `test/collections.test.ts`: 3 tests, 3 pass, 0 fail (12-07) |
| Real-data test | **Passed 12-07** on BPI 2019, 93,445 invoice rows, rule written first. Log as it is: 0 overdue, no due day invented. With a stated 30-day test term: 14,347 overdue, 573 drafts, 0 missing, 0 extra, 0 figure mismatches. Details in `METRICS.md`. |
| AI (paid) test | None needed: the register is read by column map, no model. |
| Hand test | Not run. |
| Sends anything | No. No send path exists; the run ended "Nothing was sent" with the network guard loaded. |

## Limits of what the real-data test shows
- The log has no due dates, so it cannot show which real invoices were late; the 30-day term is a test input.
- The log is buyer-side (invoices received), so the vendor stands in as the party owed. Draft wording was not judged on it.

## Next
- A hand test: Ajay reads a few drafts from the made-up register and says whether the wording is right.
- A seller-side invoice set with real due dates, if one is on file or Ajay names one.

## Only Ajay decides
- Sending any reminder (never automatic).
- Making this repo public.
