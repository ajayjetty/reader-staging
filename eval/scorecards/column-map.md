# Scorecard

Model: column map (no model). 24 documents, every one made up. How the score works: docs/EVAL.md.

**No model read these.** Each document was read by code alone, from the column map a user would write for it (the map is in each case's `case.json`). Only sheets, CSVs and text tables are here: a column map cannot read a PDF. The maps were written by the generator from each document's own description, so this is the best case: a map a person writes by hand can be less exact.

| | |
|---|---|
| Values checked | 978 |
| Right | 969 |
| Kept raw (words printed where no typed value fits, kept as printed) | 9 |
| Wrong | 0 |
| Missed | 0 |
| **Invented** | **0** |
| Documents read | 24 of 24 |
| Documents that failed and should not have | 0 |
| Refused, as they should be | 0 |
| Read, though they should have been refused | 0 |

## By layout

| Layout | Documents | Right | Kept raw | Wrong | Missed | Invented |
|---|---|---|---|---|---|---|
| inspection-sheet-by-location | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-csv | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-fixed-width | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-sheet-notes | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-tabs | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-no-headings | 1 | 54 | 0 | 0 | 0 | 0 |
| invoice-sheet-totals | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-semicolon | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-fixed-width | 1 | 50 | 0 | 0 | 0 | 0 |
| invoice-no-headings | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-words-for-amounts | 1 | 38 | 2 | 0 | 0 | 0 |
| list-sheet-sections | 1 | 48 | 0 | 0 | 0 | 0 |
| list-csv | 1 | 48 | 0 | 0 | 0 | 0 |
| list-fixed-width | 1 | 48 | 0 | 0 | 0 | 0 |
| list-sheet-pounds | 1 | 48 | 0 | 0 | 0 | 0 |
| list-no-headings | 1 | 48 | 0 | 0 | 0 | 0 |
| list-pipes | 1 | 48 | 0 | 0 | 0 | 0 |
| trap-blank-under-filled | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-price-range | 1 | 22 | 2 | 0 | 0 | 0 |
| trap-zero-is-not-blank | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-as-above | 1 | 21 | 3 | 0 | 0 | 0 |
| trap-summary-line-is-not-a-row | 1 | 20 | 0 | 0 | 0 | 0 |
| trap-neither-yes-nor-no | 1 | 22 | 2 | 0 | 0 | 0 |
| trap-figures-in-thousands | 1 | 16 | 0 | 0 | 0 | 0 |

## By document

| Document | Status | Kept parser used | Pages read alone | Flags | Not right |
|---|---|---|---|---|---|
| eq-02 | saved | no | none | 3 | nothing |
| eq-04 | saved | no | none | 1 | nothing |
| eq-05 | saved | no | none | 1 | nothing |
| eq-07 | saved | no | none | 3 | nothing |
| eq-08 | saved | no | none | 1 | nothing |
| eq-10 | saved | no | none | 1 | nothing |
| inv-04 | saved | no | none | 3 | nothing |
| inv-05 | saved | no | none | 1 | nothing |
| inv-06 | saved | no | none | 1 | nothing |
| inv-08 | saved | no | none | 1 | nothing |
| inv-10 | saved | no | none | 1 | nothing |
| pl-02 | saved | no | none | 5 | nothing |
| pl-03 | saved | no | none | 1 | nothing |
| pl-05 | saved | no | none | 1 | nothing |
| pl-07 | saved | no | none | 1 | nothing |
| pl-08 | saved | no | none | 1 | nothing |
| pl-10 | saved | no | none | 1 | nothing |
| trap-01 | saved | no | none | 1 | nothing |
| trap-04 | saved | no | none | 1 | nothing |
| trap-05 | saved | no | none | 1 | nothing |
| trap-06 | saved | no | none | 1 | nothing |
| trap-07 | saved | no | none | 2 | nothing |
| trap-11 | saved | no | none | 1 | nothing |
| trap-12 | saved | no | none | 2 | nothing |
