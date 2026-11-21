# Use cases, worked

Each case says who it is for, what goes in, what comes out, and which parts are proven today. "Proven" means there is a test or a scorecard in this repository. Every file and figure used here is made up.

Two things are true of every case:

- A sheet, a CSV or a text table can be read **today, with no key**, by a column map you write (`--map`, or the tick box in the web screen).
- A PDF needs the model, and the model path **has not been run in this repository yet**. Where a case depends on it, the case says so.

---

## For builders

### 1. A file-import step for your app

**The problem.** Your users have data in spreadsheets, and every one of them lays it out differently. You do not want to write an importer per customer.

**With Reader.** Your app's table is a schema. Each customer's layout is a column map, written once (by you, or by them in a screen like Reader's). Every later file of that layout is read by code.

```ts
import { openReader, loadSchema } from "./src/index.ts";

const reader = await openReader({ dataDir: "./data" });
const schema = loadSchema("./schemas/price_list.json");
const map = JSON.parse(await fs.readFile("./maps/this-customer.json", "utf8"));

const result = await reader.read({ file: upload.path, schema, map });
if (result.status !== "saved") return showUser(result.message);   // one plain sentence
showUser(result.flags);                                           // every line passed over, every value kept as words
const rows = reader.rows(schema);                                 // typed, each value with unit, raw words, page, file
```

**What you get that a hand-written importer does not:** a value that is not a number is not silently zero (it is none, with its words kept); every skipped line is named; a second file that disagrees with the first is recorded, not overwritten.

**Proven today:** yes, for sheets, CSVs and text tables. `test/mapread.test.ts`; `eval/scorecards/column-map.md`.

### 2. "Where did this number come from?" as a feature

**The problem.** Your product shows figures that came from customers' documents. Sooner or later someone disputes one.

**With Reader.** Every value is stored with the words as printed, the page and the file. `reader.history(schema, key)` returns every reading of a row, newest first. The web screen's source panel is about a hundred lines you can copy: it shows the page text with the words marked.

**Proven today:** the storage and the panel, yes (`test/web.test.ts`, checked in a browser). On a PDF it shows a picture of the page with the value boxed (`test/pdfboxes.test.ts`).

### 3. A test set for your own reader

**The problem.** You have built or bought a document reader and have no honest way to score it.

**With Reader.** The golden set (51 made-up documents with answer keys, twelve of them traps) and the scorer are plain files. The scorer takes rows in a simple shape and an answer key. Use them on your own tool. The five outcomes (right, kept raw, wrong, missed, invented) are defined in `docs/EVAL.md`.

**Proven today:** yes. `npm run eval`; `test/eval.test.ts`.

---

## For startups

### 4. Supplier price lists into one comparable table

**Who.** A procurement or marketplace product that takes price lists from many suppliers.

**In.** Each supplier's list, in the layout they send: a PDF table, a stock export with section rows, a CSV.

**Out.** One table keyed by item code. Prices typed with their unit and terms (list or net). Weights in one unit whatever the file printed. Lead times in days whether the file said days or weeks. Where a supplier printed "Call for quote", no price and the words kept.

**The part that matters commercially.** When this month's list changes a price, last month's reading is still there. `reader conflicts` lists what changed against what, and why the one that shows was chosen.

**Run it now:**

```bash
sh setup.sh
```

That is this case, on four made-up files.

**Proven today:** the whole flow with the stand-in model on the example files, and with column maps on the sheet and the CSV. With a real model on the PDFs: not yet run.

### 5. Invoices into lines you can check

**Who.** A bookkeeping or spend product.

**In.** Invoices as PDFs, sheets and CSV exports.

**Out.** One row per billed line (`schemas/invoice_lines.json`): quantity, unit price, the line's amount as printed.

**What Reader will not do, on purpose.** If an invoice prints a quantity and a unit price and leaves the amount blank, the amount is "not stated". Reader does not multiply. A total that was never printed is not a fact about the document. Your product can compute it, and should label it as computed.

**Proven today:** ten made-up invoice layouts with answer keys are in the golden set. The five that are sheets, CSVs or text read correctly by column map. No model has read the PDF ones yet.

### 6. The same report every month, as a data set

**Who.** An analytics product, or an analyst.

**In.** The same supplier's list, or the same inspection sheet, every month.

**Out, today.** `reader series` gives one typed row per item per date, wide or long, as CSV; `reader gaps` reports missing months and fills none; `reader diff` says what changed between two dates. Run it on a made-up year: `npm run example:year`.

**Not built.** Parquet output, loaders for data-frame tools and a worked panel analysis. They could not be run on the machine this was built on, so they are not claimed. `docs/ANALYSIS.md` says what the data set can and cannot support.

**A caution that goes with this use.** A data set made this way shows that two things moved together in the reports that were read. It does not show why.

**Proven today:** a made-up year of monthly lists read by column maps into a series of 69 rows, every one checked against what the supplier listed (`test/series.test.ts`). With a model on PDFs: not run.

---

## For enterprises

### 7. Reading files that may not leave the building

**The constraint.** Documents cannot be sent to an outside service.

**Today.** The column-map path sends nothing anywhere: it is code on your machine. That covers sheets, CSVs and text tables. PDFs need the model, and the model is a hosted service, so today PDFs do not meet this constraint.

**On the roadmap for June 2027.** A local model, and kept parsers run on your own machine in a locked-down sandbox.

**Proven today:** the column-map path makes no network call by construction (it never loads the vendor's client). There is no test yet that fails if a socket opens; that test is task 110.

### 8. An audit trail for figures in a report

**The need.** A figure in a board paper or a filing must be traceable to a source document.

**With Reader.** Each value carries its file and page and the words as printed; each read is a run with its flags; each disagreement between sources is recorded with which value shows and why.

**What is missing for a real audit.** Reader does not record who read or changed what. There are no accounts. A person's corrections are stored with the name they give, when and why, but a name typed at a prompt is not proof of who it was. Treat today's trail as "where the value came from", not "who touched it".

### 9. Inspection and test records into one register

**Who.** Maintenance, quality and safety teams.

**In.** Inspection sheets from contractors, each in their own form.

**Out.** One reading per row (`schemas/equipment_readings.json`): the tag, what was measured, the figure, its limits, pass or fail, the date, the inspector.

**The rule that matters here.** "Gauge fogged" where a reading should be is not a reading. It is stored as no value with those words kept, and it is flagged. A register that quietly holds a zero there is dangerous.

**Proven today:** ten made-up inspection layouts with answer keys; six read correctly by column map. No model has read the PDF ones yet.

---

## For a person at home

Reader is built for business files, but two honest uses exist today for anyone with a spreadsheet and no key:

- **A bank or card export (CSV) into a tidy table.** Write a column map once for your bank's layout. Each month's file is read the same way, and a row that changed between two exports is flagged.
- **Utility readings over a year.** One row per reading per date, with the unit kept.

What is not there for home use: receipts and paper bills (they are scans, and Reader has no OCR), and any kind of phone app.

---

## What none of these cases should assume

- That a model has read these documents. It has not, yet.
- That a score on made-up documents carries over to yours. Make answer keys for a few of your own files and run `reader compare`.
- That Reader decides anything. It reads, keeps the evidence, and says what it could not read.
