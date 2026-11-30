# Scorecard

Model: replay of recorded answers. 23 documents, every one made up. How the score works: docs/EVAL.md.

**Recorded use (no call was made for this card):** 230 tokens in, 125,283 out, 585,127 read from cache, 21 calls; no price on file for replay of recorded answers, so no estimate.

**10 rows** were matched to the key by everything but one key field, which is counted wrong. Matched by the whole key only, the same reads count: right 995, kept raw 6, wrong 1, missed 84, invented 90.

**Already seen.** The answers were recorded in an earlier run, and the code and the schemas were changed after looking at them. This is not a fresh score and must not be quoted as one.

| | |
|---|---|
| Values checked | 1098 |
| Right | 1075 |
| Kept raw (words printed where no typed value fits, kept as printed) | 6 |
| Wrong | 11 |
| Missed | 0 |
| **Invented** | **6** |
| Documents read | 21 of 23 |
| Documents that failed and should not have | 0 |
| Refused, as they should be | 2 |
| Read, though they should have been refused | 0 |

## By layout

| Layout | Documents | Right | Kept raw | Wrong | Missed | Invented |
|---|---|---|---|---|---|---|
| inspection-table | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-sheet-by-location | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-csv | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-two-pages | 1 | 80 | 0 | 10 | 0 | 0 |
| inspection-sheet-notes | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-limits-as-words | 1 | 52 | 2 | 0 | 0 | 0 |
| inspection-no-headings | 1 | 54 | 0 | 0 | 0 | 0 |
| pdf-price-list | 3 | 166 | 2 | 0 | 0 | 0 |
| messy-stock-sheet | 1 | 63 | 1 | 0 | 0 | 0 |
| two-source-survey | 1 | 41 | 0 | 1 | 0 | 6 |
| scan | 1 | 0 | 0 | 0 | 0 | 0 |
| merged-heading-quote | 1 | 31 | 1 | 0 | 0 | 0 |
| plain-csv | 1 | 32 | 0 | 0 | 0 | 0 |
| old-excel | 1 | 0 | 0 | 0 | 0 | 0 |
| invoice-classic | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-numbered-tax | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-blocks | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-sheet-totals | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-semicolon | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-fixed-width | 1 | 50 | 0 | 0 | 0 | 0 |
| invoice-two-pages | 1 | 90 | 0 | 0 | 0 | 0 |

## By document

| Document | Status | Kept parser used | Pages read alone | Flags | Not right |
|---|---|---|---|---|---|
| eq-01 | saved | no | none | 2 | nothing |
| eq-02 | saved | no | none | 1 | nothing |
| eq-04 | saved | no | none | 2 | nothing |
| eq-06 | saved | no | none | 1 | wrong: p-102 + discharge pressure (bar) + 2026-08-15 measure; wrong: v-220 + seat leakage (ml/min) + 2026-08-15 measure; wrong: hx-07 + outlet temperature (c) + 2026-08-15 measure; wrong: hx-07 + pressure drop (kpa) + 2026-08-15 measure; wrong: fan-3 + vibration (mm/s) + 2026-08-15 measure; wrong: tk-12 + level (%) + 2026-08-15 measure; wrong: tk-12 + wall thickness (mm) + 2026-08-15 measure; wrong: cmp-1 + oil temperature (c) + 2026-08-15 measure; wrong: p-101 + discharge pressure (bar) + 2026-08-15 measure; wrong: p-101 + motor current (a) + 2026-08-15 measure |
| eq-07 | saved | no | none | 2 | nothing |
| eq-09 | saved | yes | none | 2 | nothing |
| eq-10 | saved | no | none | 2 | nothing |
| ex-01 | saved | no | none | 0 | nothing |
| ex-02 | saved | no | none | 0 | nothing |
| ex-03 | saved | no | none | 8 | invented: bw-1001 category; invented: bw-1003 category; invented: bw-1003 category; invented: bw-2001 category; invented: bw-2001 category; wrong: bw-1005 description; invented: bw-1005 category |
| ex-04 | saved | yes | none | 0 | nothing |
| ex-05 | refused, as it should be | no | none | 0 | nothing |
| ex-06 | saved | no | none | 2 | nothing |
| ex-07 | saved | no | none | 0 | nothing |
| ex-08 | saved | no | none | 0 | nothing |
| ex-09 | refused, as it should be | no | none | 0 | nothing |
| inv-01 | saved | no | none | 1 | nothing |
| inv-02 | saved | no | none | 1 | nothing |
| inv-03 | saved | no | none | 1 | nothing |
| inv-04 | saved | no | none | 2 | nothing |
| inv-05 | saved | no | none | 1 | nothing |
| inv-06 | saved | no | none | 1 | nothing |
| inv-07 | saved | no | none | 1 | nothing |
