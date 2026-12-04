# How Reader is scored

A document reader should be judged by numbers anyone can re-run, on documents anyone can look at. This page says how Reader's numbers are made. Run it with:

```bash
npm run eval
```

## The golden set

`eval/golden/` holds one folder per document. Each has a `case.json`: the schema to read against, the file, and the **answer key**, which is what a perfect read stores for every field of every row.

Every document in the set is made up. No real company, person or figure is in it, and none may be added.

Today the set holds 51 documents: the nine example files, and forty-two made by `eval/make/` (`npm run golden`): ten invoices, ten inspection sheets and ten price lists, each in a layout of its own, and twelve traps. The stand-in model can read only the nine. The forty-two have not been read by any model yet; the first real scorecard waits for the first run with a key.

## The traps

Twelve small documents (`eval/make/traps.ts`), each built to tempt a reader into storing something the page does not state. A blank cell under a filled one. A total that could be worked out from quantity and price. A bare number where its neighbours say kilograms. A price given as a range. Zero beside blank. "As above". A summary line that looks like a row. The same item twice with two prices. A line on the page that gives the reader orders. A date with no year. "Limited" where yes or no goes. A heading that says figures are in thousands. In every one the right answer is the dull one: what is printed, as printed, and "not stated" for the rest.

An answer key says one of three things about each field:

| In the key | Means |
|---|---|
| a value (`0.42`, `"fastener"`, `true`) | The file states this. Numbers are in the schema's unit, so "2.2 lb" in a kilogram field is `0.997903`. |
| `null` | The file does not state it. The only right answer is "Not stated". |
| `{ "printed": "Call for quote" }` | The file prints words where a typed value goes. The right answer is no value, with exactly those words kept. |

## The five outcomes

Every field of every row lands in exactly one:

| Outcome | What happened | How bad |
|---|---|---|
| **Right** | The key's value was read, or the key says not stated and the read says not stated | |
| **Kept raw** | Words were printed where no typed value fits, and the read kept them with no value | Right. Counted apart so it can be seen |
| **Wrong** | The file states one value and the read stored another | Bad |
| **Missed** | The file states a value and the read stored none | Bad, but visible: the row shows a gap |
| **Invented** | The file does not state it and the read stored a value | The worst. A number nobody printed, sitting in a table looking like the others |

A row that matches the key in all but one key field (and in at least three quarters of its other stated values, with no second row it could be) is one wrong value, and the scorecard prints the count by whole keys beside it. A row in the key that was not read earns nothing for fields the file leaves unstated, and counts each of its stated values as missed. A row that was read and is not in the key counts each of its values as invented.

Reader exists to keep **invented** at zero. A scorecard with any invented value is a failing scorecard, whatever else it says.

## What "the same" means

- Numbers: equal to six decimal places.
- Words: equal without regard to capital letters or runs of spaces. This is strict. A model that tidies "Hex bolt M8 x 40, zinc" into "M8x40 zinc hex bolt" is marked wrong, because the schema asked for the description as printed.
- Yes or no, days and list values: equal.
- Rows are paired by the schema's key. When a file prints the same key twice, the first printing is paired with the first in the answer key, the second with the second.
- Extras (facts no field holds) are not scored.

## Units, counted apart

A figure can be right and its unit made up. So a case may say which unit its document prints for a field: `"units": { "unit_price": "usd_per_each" }`, or `null` when it prints none anywhere (no sign beside the figure, no heading, no note). For each row that was read:

| The document prints | The read stored | Counts as |
|---|---|---|
| a unit | a value in that unit | right unit |
| a unit | a value in another unit, or in none | wrong unit |
| none | no unit | right unit |
| none | a value with a unit | **invented unit** |

A unit never changes the five outcomes above, so scorecards made before this rule still compare. A field the case names no unit for is not checked. A read by a column map is not checked either: there the user states the unit.

## Files that should be refused

Some files should not be read at all: a scan with no text, an old Excel file. Their case says `"refused": true`. Refusing them is the right result. Reading one anyway is counted, and everything stored from it is invented.

## What the scorecard does not tell you

- **A stand-in scorecard proves the eval runs, and nothing else.** The stand-in is code that knows the example files.
- A score on made-up documents is a score on made-up documents. Real files are messier in ways nobody thought to make up. Test on your own, with your own answer keys: `reader compare <run> <key.json>`.
- It does not measure time. That is on each run (`reader runs --detail <run>`). A scorecard made with a real model says what the whole run used and its estimated cost.

## Adding a document

1. Make the document from made-up data. Prefer a generator in code, so the key cannot drift from the file.
2. Make a folder under `eval/golden/` with the file and a `case.json`:

   ```json
   {
     "id": "inv-03",
     "schema": "invoice_lines",
     "file": "invoice-03.pdf",
     "layout": "invoice-two-column",
     "rows": [ { "invoice_number": "INV-1042", "line_number": 1, "quantity": 12, "unit_price": 4.5, "due_date": null } ]
   }
   ```

   `layout` is a name shared by documents printed from one template; the scorecard groups by it. A field left out of a row means "not stated".
3. Read the key against the document yourself, field by field. A wrong key is worse than no key.
4. **Try it alone, in a folder of its own, before it joins the set.** With no key set, `npm run eval` reads the example files only, so your document would be left out. Give a sheet, a CSV or a text table a column map in its `case.json` and read it by that, with no key. For the CSV `invoice_number,line,qty,price` with the rows `INV-1042,1,12,4.50` and `INV-1042,2,3,`:

   ```json
   {
     "id": "try-01",
     "schema": "invoice_lines",
     "file": "try-01.csv",
     "layout": "try-csv",
     "rows": [
       { "invoice_number": "INV-1042", "line_number": 1, "quantity": 12, "unit_price": 4.5 },
       { "invoice_number": "INV-1042", "line_number": 2, "quantity": 3 }
     ],
     "map": {
       "schema": "invoice_lines",
       "columns": {
         "invoice_number": "invoice_number",
         "line_number": "line",
         "quantity": { "heading": "qty", "unit": "each" },
         "unit_price": { "heading": "price", "unit": "usd" }
       }
     }
   }
   ```

   ```bash
   npm run eval -- --golden ./my-golden --by-map --out ./my-cards
   ```

   It prints one line for your document. A wrong or invented value means the key or the map is wrong. A PDF has no column map, so its score waits for a run with a key; say so in your pull request.
5. Move the folder under `eval/golden/` and make the committed scorecard again (`npm run eval -- --by-map`). Tests hold the count of documents and the scorecard, so they will fail until both are updated; say in your pull request why they changed.

## The rule for changes

The scorecards in `eval/scorecards/` are committed. A change that lowers right, or raises wrong, missed or invented, on any committed scorecard does not merge without a written reason in the pull request.
