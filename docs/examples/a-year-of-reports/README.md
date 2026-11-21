# A year of monthly reports into one table over time

A worked example you can run. It needs no key and sends nothing anywhere.

```bash
npm run example:year
```

## The situation

One supplier sends its price list every month of 2026. Real life happens to it:

- prices drift, each item at its own pace, and one steps up in May
- an item is added in April; another is dropped after August
- one item is left off the June list and is back in August
- the July list never arrives
- in March one price is "POA"
- in October the supplier changes its layout: other headings, another order of columns, lead times in weeks where they were in days, a workbook where there was a CSV

Every item and figure is made up; the files are made by `make.ts`.

## What you do

Two column maps for the year: one for the layout used until September, one for the layout from October. Each names the date of its file, because the old layout prints none and the new one prints the month in words.

## What comes out

**A series**: one row per item per month, 69 rows in 11 months, every field typed and in one unit whatever the file used.

```text
  item         01     02     03     04     05     06     08     09     10     11     12
  YR-03      0.07   0.07   0.07   0.07   0.07          0.08   0.08   0.08   0.08   0.08
  YR-04      2.85   2.86  [POA]   2.88    2.9   2.91   2.93   2.94   2.95   2.96   2.98
  YR-05       5.6   5.64   5.69   5.73   5.78   5.82   5.91
  YR-07                          18.98  19.05  19.13  19.28  19.35  19.43   19.5  19.58
```

It is written as two CSVs in `out/`: **wide** (one line per item per month, a column per field, each number with its unit) and **long** (one line per item per month per field). The item is the entity; the date is the time. That is the shape panel methods and data-frame tools take.

**What is missing, said and not filled:**

```text
  YR-03 is on the lists from 2026-01-01 to 2026-12-01, but not on 2026-06-01
  Not on the latest list: YR-05
```

**What changed over the year:**

```text
  YR-06 price: 64 to 76.07 (+18.9%)
```

## The rules that make this safe to analyse

- **A blank is a blank.** June's row for YR-03 does not exist. May's price is not carried into June. There is no July row for anything, because there was no July file.
- **"POA" is not a number.** March's price for YR-04 is no value, with the words kept. It is not zero, and it is not February's price.
- **The layout change does not leak into the data.** October's "2 weeks" is 14 days, in the same column as September's "14".
- **The series is what the files said.** A correction you make yourself changes the table of what is true now; it does not rewrite what a month's report stated.

## What Reader cannot know

- **That July is missing.** It knows the months it was given files for. If you expect a file every month, the missing month is yours to notice from the list of dates on file. (Telling Reader the dates to expect is task 100.)
- **Why a row is gone.** "Not on the latest list" may mean discontinued, or a short file. The files do not say.
- **What it means.** A series made this way shows that things moved together in the reports that were read. It does not show why.

## Loading it

The wide CSV loads into any data-frame tool as it is. In pandas, for example, reading it with the item code and `_date` as the two-level index gives the entity-then-time layout that panel regression libraries ask for. No analysis is run in this repository: the machine it was built on has none of those libraries installed, and nothing is claimed that was not run.
