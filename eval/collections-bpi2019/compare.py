"""Collections real-data check, step 3: every draft line against the expected answer from make_register.py.
usage: python3 -I compare.py <folder>
"""
import json, re, sys
from decimal import Decimal
from pathlib import Path

S = Path(sys.argv[1])
expected = {e["invoice"]: e for e in json.loads((S / "expected-B.json").read_text())}
line = re.compile(r"^- (\S+): (-?[0-9]+\.[0-9]{2}) EUR, due (\d{4}-\d{2}-\d{2}) \((-?\d+) days ago\)$")
got, drafts, no_address, bad_lines = {}, 0, 0, []
for f in sorted((S / "drafts-B").glob("*.draft.txt")):
    drafts += 1
    text = f.read_text().splitlines()
    no_address += text[1] == "To: (no address on file)"
    for t in text:
        if t.startswith("- "):
            m = line.match(t)
            if not m:
                bad_lines.append(t)
                continue
            assert m[1] not in got, f"invoice in two drafts: {m[1]}"
            got[m[1]] = {"amount": m[2], "due": m[3], "days_late": int(m[4])}

missing = sorted(set(expected) - set(got))
extra = sorted(set(got) - set(expected))
days_off = [k for k in got.keys() & expected.keys() if got[k]["days_late"] != expected[k]["days_late"]]
due_off = [k for k in got.keys() & expected.keys() if got[k]["due"] != expected[k]["due"]]
cents_off = [k for k in got.keys() & expected.keys()
             if Decimal(got[k]["amount"]) != Decimal(expected[k]["amount"]).quantize(Decimal("0.01"))]
vendors = len({e["vendor"] for e in expected.values()})
report = {
    "expected_invoices": len(expected), "invoices_in_drafts": len(got), "missing": len(missing), "extra": len(extra),
    "days_late_mismatch": len(days_off), "due_mismatch": len(due_off), "amount_cent_mismatch": len(cents_off),
    "unparsed_lines": len(bad_lines), "drafts": drafts, "expected_drafts": vendors, "drafts_no_address": no_address,
    "examples": {"missing": missing[:5], "extra": extra[:5], "days": days_off[:5], "cents": cents_off[:5],
                 "unparsed": bad_lines[:3]},
}
print(json.dumps(report, indent=2))
