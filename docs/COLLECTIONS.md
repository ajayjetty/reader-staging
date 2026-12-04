# Collections

The invoices overdue on a day you give, and a reminder **drafted** for each customer. **Reader sends nothing.** It writes drafts to a folder; you read each one, change it, and send it yourself.

```bash
npm run reader -- read examples/collections/register.csv --schema invoices_due --map examples/collections/register.map.json
```

```bash
npm run reader -- collections --as-of 2026-12-04 --from "Your name" --out drafts
```

- **What counts as overdue:** the due day is before the day given, an amount still owed is stated, and no day of payment is on file. All of it is what your own files say: a register read by a column map with no model, or invoices read by the model.
- **Not drafted, listed to check first:** an invoice whose files disagree on the amount, the due day or the payment, whichever file shows; an amount printed as words ("TBC").
- **Every figure in a draft** is a stored value. The wording is a plain template, firmer as the oldest invoice gets later (30 and 60 days). Edit `src/collections.ts`, or the draft, to change it.
- **The schema** is `schemas/invoices_due.json`, one row per invoice.

Tested with no key in `test/collections.test.ts`, on the made-up register in `examples/collections/`.
