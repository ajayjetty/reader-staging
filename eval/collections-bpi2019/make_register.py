"""Collections real-data check, step 1: a register from the BPI 2019 log, and the expected answer, computed here and
independently of Reader. No model. Rules are the ones written in METRICS.md before the data was opened.

usage: python3 -I make_register.py <BPI_Challenge_2019.xes> <out folder>
"""
import csv, json, sys, xml.etree.ElementTree as ET
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

AS_OF = date(2018, 7, 1)
TERM_DAYS = 30  # arm B only: a test input, not a fact in the log

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

def local(tag):
    return tag.rsplit("}", 1)[-1]

rows, seen, traces = [], set(), 0
for _, el in ET.iterparse(src, events=("end",)):
    if local(el.tag) != "trace":
        continue
    traces += 1
    case = {c.get("key"): c.get("value") for c in el if local(c.tag) != "event"}
    receipts, clears = [], []
    for ev in el:
        if local(ev.tag) != "event":
            continue
        a = {c.get("key"): c.get("value") for c in ev}
        day = date.fromisoformat(a["time:timestamp"][:10])
        if a["concept:name"] == "Record Invoice Receipt" and day <= AS_OF:
            receipts.append((day, a.get("Cumulative net worth (EUR)")))
        elif a["concept:name"] == "Clear Invoice" and day <= AS_OF:
            clears.append(day)
    el.clear()
    if not receipts:
        continue
    key = case["concept:name"]
    assert key not in seen, f"case id twice: {key}"
    seen.add(key)
    first_day, raw_amount = min(receipts, key=lambda r: r[0])
    rows.append({
        "key": key,
        "vendor": case.get("Vendor") or "",
        "invoice_date": first_day,
        "amount": Decimal(raw_amount) if raw_amount is not None else None,
        "paid_on": min(clears) if clears else None,
    })

def write(arm, with_due):
    path = out / f"register-{arm}.csv"
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Invoice", "Vendor", "Email", "Received", "Due", "Owed (EUR)", "Cleared"])
        for r in rows:
            due = (r["invoice_date"] + timedelta(days=TERM_DAYS)).isoformat() if with_due else ""
            amt = format(r["amount"], "f") if r["amount"] is not None else ""
            w.writerow([r["key"], r["vendor"], "", r["invoice_date"].isoformat(), due, amt,
                        r["paid_on"].isoformat() if r["paid_on"] else ""])
    (out / f"register-{arm}.map.json").write_text(json.dumps({
        "schema": "invoices_due",
        "columns": {
            "invoice_number": "Invoice", "customer": "Vendor", "customer_email": "Email",
            "invoice_date": "Received", "due_date": "Due",
            "amount_due": {"heading": "Owed (EUR)", "unit": "eur"}, "paid_on": "Cleared",
        },
    }, indent=2))

write("A", False)
write("B", True)

# Expected, from the documented rule: due before the as-of day, an amount above zero stated, no payment day on file.
expected = []
for r in rows:
    due = r["invoice_date"] + timedelta(days=TERM_DAYS)
    if due < AS_OF and r["paid_on"] is None and r["amount"] is not None and r["amount"] > 0:
        expected.append({"invoice": r["key"], "vendor": r["vendor"], "due": due.isoformat(),
                         "days_late": (AS_OF - due).days, "amount": format(r["amount"], "f")})
open_naive = sum(1 for r in rows if r["paid_on"] is None)
summary = {
    "as_of": AS_OF.isoformat(), "term_days_arm_b": TERM_DAYS, "traces_in_log": traces,
    "rows_with_receipt_by_as_of": len(rows), "open_not_cleared_naive": open_naive,
    "no_amount_rows": sum(1 for r in rows if r["amount"] is None),
    "expected_arm_a_overdue": 0, "expected_arm_b_overdue": len(expected),
    "expected_arm_b_vendors": len({e["vendor"] for e in expected}),
}
(out / "expected-B.json").write_text(json.dumps(expected))
(out / "summary.json").write_text(json.dumps(summary, indent=2))
print(json.dumps(summary, indent=2))
