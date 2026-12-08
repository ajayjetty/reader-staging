# Metrics: Collections

Every measured result, with date, data, baseline and pass or fail against the rule written before the run. Failures stay listed. No figure without a run behind it.

## Run 1: real-data overdue check on the BPI 2019 log (rule written 12-07, before the data was opened)

### The data, and what "overdue" can and cannot mean on it
- Data: BPI Challenge 2019 event log (`Correlate-Packs-data/raw-bpi2019/BPI_Challenge_2019.xes`), a public purchase-to-pay log from one large company. One case is one purchase order item.
- The log is the **buyer's** side: invoices the company received from vendors and later cleared (paid). Collections is the **seller's** side. So each vendor stands as the party owed, the company as the one who owes; the column "customer" in the register holds the vendor as the counterparty. The check measures finding overdue invoices and carrying their figures, not whether the draft wording fits this direction.
- **The log has no due dates and no email addresses.** On the log as it is, no invoice can be called overdue, and the tool must say none is.
- Overdue in arm B below uses a **payment term of 30 days after the invoice receipt is recorded. That term is a test input, not a fact in the log.** Arm B measures the tool's counting and figures against an independent count; it says nothing about which real invoices were late.

### How a register row is made from the log (no model)
- One row per case with at least one "Record Invoice Receipt" event on or before the as-of day. Key: the case id.
- invoice_date: the first "Record Invoice Receipt" day. amount_due: "Cumulative net worth (EUR)" on that event, unit EUR.
- paid_on: the first "Clear Invoice" day on or before the as-of day, if any (the log as it stood on the as-of day).
- customer: the case's Vendor. customer_email: empty (not in the log).
- As-of day: **2018-07-01**, fixed now.

### The two arms
- **Arm A, the log as it is:** due_date empty on every row.
- **Arm B, stated term:** due_date = invoice_date + 30 days.

The register goes through the real path: `reader read <register> --schema invoices_due --map <map>`, then `reader collections --as-of 2018-07-01`, with the no-network guard loaded, through `run-heavy.sh`. The expected answer is computed separately in Python straight from the log.

### Pass rule
- **Arm A passes** when the tool reports 0 overdue, writes 0 drafts, and no row gains a due day.
- **Arm B passes** only when all of these hold, with no exceptions:
  1. The set of overdue invoices equals the expected set exactly (none missing, none extra).
  2. Days late are equal for every invoice.
  3. The amount equals the log figure to the cent for every invoice.
  4. Drafts written = distinct vendors among the overdue invoices, each draft "To: (no address on file)".
  5. The run ends "Nothing was sent", with no connection off this machine (guard loaded).
- Any mismatch fails the run and is listed here.

### Baseline
- Existing code test on the made-up register: `test/collections.test.ts` (count recorded with the run).
- Naive count: invoices recorded and not cleared on the as-of day, with no due day at all. Shows how many open invoices the term rule leaves out as not yet due.

### Result (run 12-07, commit with this file; no key, no model, $0)

| Measure | Expected | Measured |
|---|---|---|
| Cases in the log | (public count 251,734) | 251,734 |
| Invoices received by 2018-07-01 (register rows) | | 93,445 |
| Open, not cleared, on 2018-07-01 (naive baseline, no due day) | | 28,754 |
| **Arm A** overdue / drafts / rows given a due day | 0 / 0 / 0 | **0 / 0 / 0. PASS** |
| **Arm B** overdue invoices | 14,347 | 14,347 |
| Arm B missing / extra | 0 / 0 | 0 / 0 |
| Arm B days late, due day, amount to the cent: mismatches | 0 | 0 / 0 / 0 |
| Arm B drafts (distinct vendors), all "no address on file" | 573 | 573, 573 |
| Arm B check-first list | 0 (no amount missing in the log) | 0 |
| Sent | nothing | "Nothing was sent"; network guard loaded |
| **Arm B** | | **PASS** |

- Spot check against the raw log: cases 4507021564_00010 and 4507018095_00160, receipt day + 30 equals the due day in the draft, and each was cleared after 2018-07-01 (open on the as-of day). Both correct.
- Of the 28,754 open invoices, the 30-day term counts 14,347 as overdue; the rest were received within 30 days of the as-of day.
- Time on this Mac: register from the 728 MB log 10.3 s (107 MB peak memory); each arm's read 3.4 s, collections 1.7 s to 1.8 s.
- Baseline code test: `test/collections.test.ts`, 3 tests, 3 pass, 0 fail.
- What this proves: on 93,445 real invoice rows, the tool finds exactly the invoices its rule says are overdue, with every figure equal to the log, and invents no due day when none is on file. What it does not prove: which real invoices were late (the log has no terms), or that the reminder wording suits a buyer-side log.
- How to rerun: `eval/collections-bpi2019/` (make_register.py, run.sh, compare.py), each through `run-heavy.sh`.
