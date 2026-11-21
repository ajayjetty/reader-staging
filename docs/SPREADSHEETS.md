# Spreadsheets: where Reader stands

This is the account that task 050 of `TASKS.md` asks for: the spreadsheet work of the roadmap's February, what is proven, and what is not. Written 2026-11-21.

## What is proven

**Read with no model, by a column map.** A sheet, a CSV or a text table is read by code from a map the user writes. Scored on the 24 golden documents of those kinds (`eval/scorecards/column-map.md`): 969 values right, 9 kept as printed words, none wrong, none missed, none invented. The maps were written by the document generator, so that is the best case; a test proves the scorecard check catches a reader that gets a value wrong or invents one.

**What a workbook really holds** (`test/sheets.test.ts`, `test/mapread.test.ts`):

| In the file | What Reader does |
|---|---|
| Several sheets | Each is a page; a value says which sheet it is from |
| A cell's place | Every value from a sheet or a CSV carries its cell (`Stock!D9`) |
| A cell merged across columns | Its value once, in its first cell |
| A cell merged down rows | Its value on each row it covers, named in a flag as the sheet's own statement |
| A formula | The result the sheet stored; never worked out again. One with no stored result reads as empty, and is flagged |
| Hidden rows, columns, sheets | Read like any other, and named in a flag |
| A date cell | A day, YYYY-MM-DD |
| A number with a plain format | As the sheet shows it: "$1,204.50", "12.5%" |
| A number kept as text | Read as written, and counted in a flag |
| Title rows, blank rows, section rows, notes | Passed over, each named in a flag; a section row can give a field to the rows under it |
| The file's own count and totals | Checked against the rows read; a difference is said with both figures. A total never fills a row |
| A CSV's dialect | Comma, semicolon, tab or pipe; a byte-order mark; Windows-1252 and UTF-16; a line break inside a quoted cell |
| The next file of the same layout | The saved map is offered again, found by the layout's fingerprint or by its row of headings |

**A worked example** that runs from a clean clone: `docs/examples/twelve-suppliers/`.

## What is not done

| Task | State |
|---|---|
| 035, 036: old `.xls`, and replacing the spreadsheet library | Waiting on the owner's decision. The reader on the npm registry has two open high-severity advisories with no fix there |
| 046: very large sheets in bounded memory | Partly. Measured: 100,000 rows in 4.3 s and 486 MB (`docs/PERFORMANCE.md`). Memory grows with the file. A workbook of that size has not been run |
| A formula's own text beside its value | Not kept. A value's shape has no place for it yet |
| Custom number formats | Give the plain number. Only currency, thousands separators, fixed decimals and percent are shown as the sheet shows them |
| A block merged both across and down | Carries its first column down only |
| Pivot tables, charts, comments, colours that carry meaning | Not read |
| A model reading these same sheets | Never run. Whether a model does as well on a sheet as a column map does is unknown |

## The target, and whether it was met

The roadmap set no figure for February, on purpose: it said "at the month's target, or a written account of why not". The honest position is this. For the no-model path the target a user would care about (nothing wrong, nothing invented, on every sheet in the golden set) is met, on documents we made ourselves. For the model path there is no score at all. The spreadsheet month cannot be called done until a real model has read the same 24 documents and its scorecard sits beside this one.
