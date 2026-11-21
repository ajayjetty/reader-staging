# Twelve suppliers, twelve spreadsheets, one table

A worked example you can run. It needs no key and sends nothing anywhere.

```bash
npm run example:suppliers
```

## The situation

Twelve suppliers each send a price list. No two lay it out the same way:

| What differs | For example |
|---|---|
| The kind of file | seven sheets (`.xlsx`), three CSVs (one split by semicolons, one by pipes), two text files with columns lined up by spaces |
| The headings | "Item code", "Item No.", "code", "part_no", "Our ref" all mean the item's code |
| The order of columns | one supplier puts the description first |
| The units | weights in kilograms or pounds; lead times in days or weeks |
| Yes and no | "Yes"/"No", or "Y"/"N" |
| Extras | blank rows above the headings, a section name, a note at the foot |
| Gaps | one prints "Call for quote" where a price goes; one leaves a price blank |

They sell overlapping items, so the same item code turns up in several lists, at several prices, on several dates. Every supplier, item and figure here is made up; the files are made by `make.ts`.

## What you do

For each supplier you write a column map once: which heading is which field, in what unit. Each one is a few lines. They are in `files/<supplier>/map.json`. Here is the one for the supplier who uses pounds and "Y"/"N":

```json
{
  "schema": "price_list",
  "reportDate": "2026-09-15",
  "columns": {
    "sku": "Item No.",
    "description": "Item",
    "pack_size": "Qty/Pack",
    "unit_price": { "heading": "Net $", "unit": "usd_per_each" },
    "weight": { "heading": "Weight (lb)", "unit": "lbs" },
    "in_stock": { "heading": "Avail?", "yes": ["Y"], "no": ["N"] }
  }
}
```

Next month's file from that supplier needs no new map.

## What comes out

One table of 14 items. For each field of each item, the value from the newest list that states it, with the file and the cell it came from:

```text
  item     description                   price                 weight         price from
  IC-1001  Hex bolt M8 x 40, zinc        0.27 usd_per_each     1.9 kg         pindlewood-fixings.csv, cell C2
  IC-1003  Flat washer M8                0.03 usd_per_each     1.088622 kg    pindlewood-fixings.csv, cell C4
  IC-2002  Brass tee 15 mm               3.5 usd_per_each      0.816466 kg    garrowby-supply.xlsx, cell E5
```

Things to notice:

- **Pounds became kilograms.** "2.4 lb" is stored as 1.088622 kg, and the printed "2.4" is kept beside it.
- **A row is put together field by field.** The newest list for IC-1001 gives a price and no weight, so the weight comes from an older list that states one. Each field says which file it is from.
- **"Call for quote" is not a price.** That supplier's reading of that item has no price, and the words are kept. Another supplier's price shows instead.
- **Nothing is overwritten.** Every supplier's reading of every item is kept. The run prints one item's price across the four suppliers that list it.
- **Disagreements are on record.** Where two suppliers state different values for the same item, both are kept, with which one shows and why (the newer list; on the same day, the one read later, with a note to check).

The table is also written to `out/price_list.csv` and `out/price_list.json`.

## What this example does not show

- A model. Nothing here is read by one. A supplier who sends a PDF would need the model, and that path has not been run yet.
- A fair fight. The column maps were written by the same program that made the files. A map you write by hand for a real file may need a second try; the read tells you which headings it could not find.
- Two files with the same name. The files here are given their suppliers' names. Had two suppliers both sent `prices.xlsx`, the second would be kept as `prices (2).xlsx`, and its values would say so.
