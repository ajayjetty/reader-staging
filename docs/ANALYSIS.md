# For analysts: the data set Reader makes, and what it can support

Reader reads the same kind of report again and again and keeps every reading. `reader series` lays those readings out as one table over time. This page says exactly what that table is, so that nobody builds on something it is not.

## What the table is

One row for each **key** (the schema's key: an item code, an equipment tag and measure) on each **date** a file stated it.

| Column | What it holds |
|---|---|
| the key's fields | The entity |
| `_date` | The day the document says it is as of. A document that states none takes the day it was read, and the read is flagged |
| one column per field | The value as the file stated it, typed, in the schema's unit |
| `<field>__unit` | The unit, for a number |
| `_file`, `_readings` | The file it came from, and how many readings of that key on that date were put together |

```bash
npm run reader -- series --schema price_list --out series.csv
```

```bash
npm run reader -- series --schema price_list --shape long --out series_long.csv
```

```bash
npm run reader -- gaps --schema price_list
```

```bash
npm run reader -- diff --schema price_list --from 2026-01-01 --to 2026-12-01
```

## What you can rely on

- **A missing value is missing.** Not zero, not the last known value, not an average. A field a file did not state is empty in that row. A key a file did not list has no row for that date.
- **Words are not numbers.** "POA", "TBD", "see contract" give an empty value. The words are in the long shape's `raw` column.
- **One unit per field.** Pounds and kilograms, days and weeks are converted by a table in code. A unit that cannot be converted gives an empty value and a flag on the read, never a number in the wrong unit.
- **Nothing is overwritten.** Every reading of every file is kept. Re-reading a file replaces that file's own reading and nothing else.
- **Each value can be traced.** The file is in the row; the page, the cell and the printed words are in the store (`reader history`).

## What you must not assume

- **That the panel is balanced.** Items appear and go. `reader gaps` lists every hole. It does not fill them, and neither should you without saying so.
- **That the dates are evenly spaced.** A month with no file is simply not there. Reader does not know your reporting calendar unless you say it: `reader gaps --every month` then names the dates with no file.
- **That two readings on one date agree.** When two files of one day state a key, the row is put together by the trust order, field by field. `--every-reading` gives each reading its own row instead.
- **That the series holds your corrections.** It holds what the files stated. Corrections are in the table of rows that show (`reader rows`, `reader export`), and listed by `reader corrections`.
- **That the schema stayed the same.** If you change a schema between months, the first read afterwards says what changed. Earlier readings keep what they had; in the series a figure read under an old unit is converted to today's where the unit table can, and left in its own unit where it cannot.
- **That it has been read by a model.** Everything proven here was read by column maps from sheets and CSVs. PDFs need the model, and that path has not been run.

## What it can support, and what it cannot

It can support descriptive work straight away: how a price moved, when an item appeared, which lead times lengthened and when.

It can feed correlational and panel methods: the entity and the date are the two-level index those methods ask for (see `docs/STATE-OF-THE-ART.md` section 5 for the libraries). Whether the result means anything is a question about your data, not about Reader. Three cautions that come with data made this way:

1. **Selection.** You have the reports you were sent and chose to read. An item is in the series because someone listed it.
2. **Measurement.** A "price" is a list price, a net price or a quote, as the file said (`basis`). Mixing them is a choice you make, not one Reader makes for you.
3. **Co-movement is not cause.** Two columns that move together in a year of price lists show that they moved together in a year of price lists.

## What is not built

Parquet output (task 088), a loader for pandas and Polars (095), a schema for a validation library (096), and a worked analysis (097). None was built because none could be run on the machine this was made on, and nothing is claimed here that was not run.
