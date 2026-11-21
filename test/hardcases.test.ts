import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { fingerprintOf, pagesOf } from "../src/pages";
import { loadSchema } from "../src/schema";
import { fileText, workbookRows } from "../src/text";
import { FILES, tmp } from "./helpers";

const schema = loadSchema("price_list");
const open = () => openReader({ dataDir: tmp(), model: standInModel() });

test("a scan (a PDF with no text layer) is refused with a sentence about OCR, and stores nothing", async () => {
  const reader = await open();
  const r = await reader.read({ file: join(FILES, "5-scanned-price-list.pdf"), schema });
  assert.equal(r.status, "failed");
  assert.match(r.message, /no text layer \(a scan\), and this tool has no OCR of its own/);
  assert.equal(reader.rows(schema).length, 0);
  assert.equal(reader.runs().length, 0);
  reader.close();
});

test("a half-scanned PDF: the pages with text are read, the scanned page is flagged and never sent to be read alone", async () => {
  let pageCalls = 0;
  const model = standInModel();
  const reader = await openReader({
    dataDir: tmp(),
    model: {
      ...model,
      page: (a) => {
        pageCalls++;
        return model.page(a);
      },
    },
  });
  const r = await reader.read({ file: join(FILES, "6-half-scanned-price-list.pdf"), schema });
  assert.deepEqual([r.status, r.rows.length, r.fallbackPages, pageCalls], ["saved", 2, [], 0]);
  assert.match(r.flags.join("\n"), /page 2 had no text layer and was not read/);
  // The document says four items; two were read. Said, not hidden.
  assert.match(r.flags.join("\n"), /the document states 4 rows and 2 were read/);
  reader.close();
});

test("an old Excel file is known by its first bytes, whatever it is called", async () => {
  const bytes = readFileSync(join(FILES, "9-old-excel.xls"));
  await assert.rejects(fileText("9-old-excel.xls", bytes), /older Excel file \(\.xls\)/);
  await assert.rejects(fileText("renamed.xlsx", bytes), /older Excel file \(\.xls\)/);
  const reader = await open();
  assert.equal((await reader.read({ file: join(FILES, "9-old-excel.xls"), schema })).status, "failed");
  reader.close();
});

test("merged headings: a merged cell gives its value once, and the rows under two heading rows are read", async () => {
  const bytes = readFileSync(join(FILES, "7-quote-merged-headers.xlsx"));
  const [sheet] = await workbookRows(bytes);
  assert.deepEqual(sheet.rows[0].cells, ["Pellham-Voss Fittings quotation, valid from 2026-10-20"]);
  assert.deepEqual(sheet.rows[1].cells, ["Item", "", "Pack", "", "Price", "", "Delivery"]);
  assert.deepEqual(sheet.rows[2].cells, ["Code", "Name", "Qty", "Weight (kg)", "Each (USD)", "Terms", "Weeks"]);
  const reader = await open();
  const r = await reader.read({ file: { name: "7-quote-merged-headers.xlsx", bytes }, schema });
  assert.deepEqual([r.status, r.rows.length, r.flags.filter((f) => f.includes("states"))], ["saved", 4, []]);
  const rows = new Map(reader.rows(schema).map((x) => [x.sku, x]));
  assert.deepEqual(
    [
      rows.get("PV-700")!.unit_price,
      rows.get("PV-700")!.unit_price__basis,
      rows.get("PV-700")!.lead_time,
      rows.get("PV-700")!.lead_time__raw,
    ],
    [6.4, "net", 14, "2"],
  );
  assert.deepEqual([rows.get("PV-702")!.unit_price, rows.get("PV-702")!.unit_price__raw], [null, "on request"]);
  assert.deepEqual(
    [rows.get("PV-703")!.weight, rows.get("PV-703")!.weight__raw, rows.get("PV-703")!._observed_on],
    [null, "Not stated", "2026-10-20"],
  );
  reader.close();
});

test("two files of the same day and the same trust that disagree: both kept, the later read shows, and it says to check", async () => {
  const reader = await open();
  await reader.read({ file: join(FILES, "2-stock-export-quorrin.xlsx"), schema, sourceKind: "supplier_sheet" });
  const r = await reader.read({ file: join(FILES, "8-price-update.csv"), schema, sourceKind: "supplier_sheet" });
  assert.deepEqual([r.status, r.rows.length, r.conflicts.length], ["saved", 4, 1]);
  const c = r.conflicts[0];
  assert.deepEqual(
    [c.rowKey, c.field, c.shown.value, c.shown.file, c.other.value, c.other.file],
    ["qh-0101", "unit_price", 0.024, "8-price-update.csv", 0.021, "2-stock-export-quorrin.xlsx"],
  );
  assert.match(c.why, /same trust; the file read later shows; check which is right/);
  const rows = new Map(reader.rows(schema).map((x) => [x.sku, x]));
  // The CSV states only a price: the weight still comes from the sheet, and says so.
  assert.deepEqual(
    [rows.get("QH-0101")!.unit_price__file, rows.get("QH-0101")!.weight__file],
    ["8-price-update.csv", "2-stock-export-quorrin.xlsx"],
  );
  // The same price in both files is no disagreement. A quoted cell with a comma and a quote in it is one cell.
  assert.equal(reader.conflicts(schema).filter((x) => x.rowKey === "qh-0201").length, 0);
  assert.equal(rows.get("QH-0303")!.description, 'Rivet set, "assorted"');
  assert.deepEqual([rows.get("QH-0304")!.unit_price, rows.get("QH-0304")!.unit_price__raw], [null, "Not stated"]);
  assert.equal(reader.history(schema, "qh-0101").length, 2);
  reader.close();
});

test("a document with no line printed twice still gets a fingerprint of its own", () => {
  const a = fingerprintOf(pagesOf("Alpha report\nsku price\n\n-- 1 of 2 --\n\nmore words here\n\n-- 2 of 2 --"));
  const b = fingerprintOf(pagesOf("Item | Cost | Notes\n9 | 9 | x\n\n-- 1 of 2 --\n\nsomething else\n\n-- 2 of 2 --"));
  assert.notEqual(a, b);
});
