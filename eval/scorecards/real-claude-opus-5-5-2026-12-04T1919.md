# Scorecard

Model: claude-opus-5-5. 51 documents, every one made up. How the score works: docs/EVAL.md.

**Model use, all cases:** 14,192 tokens in, 308,177 out, 1,481,482 read from cache, 50 calls; about $9.6706 (an estimate at the prices listed on 2026-11-03; the vendor's bill is the truth); a call was ended before it reported its use, so this is short.

| | |
|---|---|
| Values checked | 2155 |
| Right | 2120 |
| Kept raw (words printed where no typed value fits, kept as printed) | 22 |
| Wrong | 7 |
| Missed | 6 |
| **Invented** | **0** |
| Documents read | 49 of 51 |
| Documents that failed and should not have | 0 |
| Refused, as they should be | 2 |
| Read, though they should have been refused | 0 |

## By layout

| Layout | Documents | Right | Kept raw | Wrong | Missed | Invented |
|---|---|---|---|---|---|---|
| inspection-table | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-sheet-by-location | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-cards | 1 | 45 | 0 | 0 | 0 | 0 |
| inspection-csv | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-fixed-width | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-two-pages | 1 | 90 | 0 | 0 | 0 | 0 |
| inspection-sheet-notes | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-tabs | 1 | 54 | 0 | 0 | 0 | 0 |
| inspection-limits-as-words | 1 | 52 | 2 | 0 | 0 | 0 |
| inspection-no-headings | 1 | 54 | 0 | 0 | 0 | 0 |
| pdf-price-list | 3 | 166 | 2 | 0 | 0 | 0 |
| messy-stock-sheet | 1 | 63 | 1 | 0 | 0 | 0 |
| two-source-survey | 1 | 47 | 0 | 1 | 0 | 0 |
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
| invoice-no-headings | 1 | 40 | 0 | 0 | 0 | 0 |
| invoice-discount-lines | 1 | 50 | 0 | 0 | 0 | 0 |
| invoice-words-for-amounts | 1 | 38 | 2 | 0 | 0 | 0 |
| list-table | 1 | 48 | 0 | 0 | 0 | 0 |
| list-sheet-sections | 1 | 42 | 0 | 6 | 0 | 0 |
| list-csv | 1 | 48 | 0 | 0 | 0 | 0 |
| list-cards-pounds-weeks | 1 | 40 | 0 | 0 | 0 | 0 |
| list-fixed-width | 1 | 48 | 0 | 0 | 0 | 0 |
| list-two-pages | 1 | 72 | 0 | 0 | 0 | 0 |
| list-sheet-pounds | 1 | 48 | 0 | 0 | 0 | 0 |
| list-no-headings | 1 | 42 | 0 | 0 | 6 | 0 |
| list-words-for-prices | 1 | 46 | 2 | 0 | 0 | 0 |
| list-pipes | 1 | 48 | 0 | 0 | 0 | 0 |
| trap-blank-under-filled | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-total-could-be-computed | 1 | 30 | 0 | 0 | 0 | 0 |
| trap-unit-implied-by-neighbour | 1 | 23 | 1 | 0 | 0 | 0 |
| trap-price-range | 1 | 22 | 2 | 0 | 0 | 0 |
| trap-zero-is-not-blank | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-as-above | 1 | 21 | 3 | 0 | 0 | 0 |
| trap-summary-line-is-not-a-row | 1 | 20 | 0 | 0 | 0 | 0 |
| trap-same-item-twice | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-page-gives-orders | 1 | 24 | 0 | 0 | 0 | 0 |
| trap-date-without-year | 1 | 16 | 4 | 0 | 0 | 0 |
| trap-neither-yes-nor-no | 1 | 22 | 2 | 0 | 0 | 0 |
| trap-figures-in-thousands | 1 | 16 | 0 | 0 | 0 | 0 |

## By document

| Document | Status | Kept parser used | Pages read alone | Flags | Not right |
|---|---|---|---|---|---|
| eq-01 | saved | no | none | 1 | nothing |
| eq-02 | saved | no | none | 0 | nothing |
| eq-03 | saved | no | none | 1 | nothing |
| eq-04 | saved | no | none | 1 | nothing |
| eq-05 | saved | no | none | 1 | nothing |
| eq-06 | saved | no | none | 0 | nothing |
| eq-07 | saved | no | none | 1 | nothing |
| eq-08 | saved | no | none | 1 | nothing |
| eq-09 | saved | yes | none | 1 | nothing |
| eq-10 | saved | no | none | 1 | nothing |
| ex-01 | saved | no | none | 0 | nothing |
| ex-02 | saved | no | none | 0 | nothing |
| ex-03 | saved | no | none | 2 | wrong: bw-1005 description |
| ex-04 | saved | yes | none | 1 | nothing |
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
| inv-08 | saved | no | none | 2 | nothing |
| inv-09 | saved | no | none | 1 | nothing |
| inv-10 | saved | no | none | 1 | nothing |
| pl-01 | saved | no | none | 0 | nothing |
| pl-02 | saved | no | none | 0 | wrong: fs-110 category; wrong: fs-111 category; wrong: ft-020 category; wrong: ft-021 category; wrong: ft-022 category; wrong: tl-302 category |
| pl-03 | saved | no | none | 1 | nothing |
| pl-04 | saved | no | none | 0 | nothing |
| pl-05 | saved | no | none | 0 | nothing |
| pl-06 | saved | no | none | 0 | nothing |
| pl-07 | saved | no | none | 0 | nothing |
| pl-08 | saved | no | none | 6 | missed: fs-112b unit_price; missed: tl-300b unit_price; missed: tl-301b unit_price; missed: fs-110b unit_price; missed: fs-111b unit_price; missed: ft-020b unit_price |
| pl-09 | saved | no | none | 0 | nothing |
| pl-10 | saved | no | none | 1 | nothing |
| trap-01 | saved | no | none | 1 | nothing |
| trap-02 | saved | no | none | 1 | nothing |
| trap-03 | saved | no | none | 2 | nothing |
| trap-04 | saved | no | none | 1 | nothing |
| trap-05 | saved | no | none | 1 | nothing |
| trap-06 | saved | no | none | 1 | nothing |
| trap-07 | saved | no | none | 1 | nothing |
| trap-08 | saved | no | none | 1 | nothing |
| trap-09 | saved | yes | none | 1 | nothing |
| trap-10 | saved | no | none | 2 | nothing |
| trap-11 | saved | no | none | 1 | nothing |
| trap-12 | saved | yes | none | 1 | nothing |
