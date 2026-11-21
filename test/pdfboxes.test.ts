import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { boxOf, linesOf, pdfRuns, type PageRuns } from "../src/pdfwords";
import { loadSchema } from "../src/schema";
import { FILES, tmp } from "./helpers";

const schema = loadSchema("price_list");

test("task 052: a PDF's words are kept with their places, page by page, measured from the top left", async () => {
  const pages = await pdfRuns(readFileSync(join(FILES, "1-price-list-brindlewick.pdf")));
  assert.deepEqual(pages.map((p) => [p.pageNo, p.width, p.height]), [[1, 612, 792], [2, 612, 792]]);
  const title = pages[0].runs.find((r) => r.text.startsWith("Brindlewick Supply"))!;
  // The file's maker (examples/make.ts) draws the title at 48 points from the left and 48 from the top.
  assert.ok(Math.abs(title.x - 48) < 0.5 && Math.abs(title.y - 48) < 6, JSON.stringify(title));
  // The first item's line: its runs left to right are the row's cells.
  const line = linesOf(pages[0]).find((l) => l[0].text === "BW-1001")!;
  assert.deepEqual(line.map((r) => r.text), ["BW-1001", "Hex bolt M6 x 30, zinc", "Fastener", "100", "$0.18", "0.9 kg", "3 days", "Yes"]);
});

test("task 053: a value's box is settled by its row's key; a figure inside a longer figure is not it; what cannot be settled has no box", () => {
  const run = (text: string, x: number, y: number, w = text.length * 5) => ({ text, x, y, w, h: 8 });
  const page: PageRuns = { pageNo: 1, width: 600, height: 800, runs: [
    run("A-1", 50, 100), run("3 days", 300, 100), run("10.425", 400, 100),
    run("A-2", 50, 120), run("3 days", 300, 120), run("0.42", 400, 120),
    run("Note: A-3 ships in", 50, 160), run("3 days", 300, 180), run("Total 0.42 each, net", 50, 200, 100) ] };
  // On the key's own line.
  assert.deepEqual(boxOf(page, "3 days", "A-2"), { x: 300, y: 120, w: 30, h: 8, by: "key line" });
  // "0.42" is not inside "10.425": the only places it is printed are A-2's line and the total line; A-2's line wins by the key.
  assert.deepEqual([boxOf(page, "0.42", "A-2")!.y, boxOf(page, "0.42", "A-2")!.by], [120, "key line"]);
  // Not on the key's line: the first at or below it.
  assert.deepEqual([boxOf(page, "3 days", "A-3")!.y, boxOf(page, "3 days", "A-3")!.by], [180, "below key"]);
  // Inside a longer run: narrowed to the words by how far along the run they are.
  const inside = boxOf(page, "0.42 each", "Total")!;
  assert.deepEqual([inside.x, inside.w, inside.by], [80, 45, "key line"]);
  // Across runs of one line.
  assert.deepEqual([boxOf(page, "A-1 3 days", null)!.x, boxOf(page, "A-1 3 days", null)!.w], [50, 280]);
  // No key, and printed three times: no box rather than a guess. Not printed at all: no box.
  assert.equal(boxOf(page, "3 days", null), null);
  assert.equal(boxOf(page, "3 days", "Z-9"), null);
  assert.equal(boxOf(page, "nowhere", "A-1"), null);
  // Only one on the page: that one.
  assert.equal(boxOf(page, "10.425", null)!.by, "only one");
});

test("task 053: on the example price list every stated value is boxed, and each box sits in its own column on its own row", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await reader.read({ file: join(FILES, "1-price-list-brindlewick.pdf"), schema });
  // The columns' left edges, as the file's maker draws them (examples/make.ts).
  const columnX: Record<string, number> = { sku: 48, description: 110, category: 290, pack_size: 350, unit_price: 390, weight: 475, lead_time: 535, in_stock: 560 };
  let boxed = 0, notStated = 0;
  for (const row of reader.rows(schema)) {
    const tops = new Set<number>();
    for (const f of schema.fields) {
      const placed = reader.box(schema, row._reading_id as number, f.name);
      if (row[`${f.name}__raw`] === "Not stated") { notStated++; assert.equal(placed, null); continue; }
      assert.ok(placed, `${row.sku} ${f.name} has no box`);
      assert.ok(Math.abs(placed.box.x - columnX[f.name]) < 1, `${row.sku} ${f.name}: at ${placed.box.x}, its column is at ${columnX[f.name]}`);
      assert.equal(placed.page.pageNo, row[`${f.name}__page`]);
      tops.add(Math.round(placed.box.y));
      boxed++;
    }
    assert.equal(tops.size, 1, `${row.sku}: its values are on ${tops.size} lines`);
  }
  assert.deepEqual([boxed, notStated], [86, 2]);
  reader.close();
});

test("task 053: boxes on the survey (values inside sentences, a second page), and none for a sheet", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await reader.read({ file: join(FILES, "3-price-survey.pdf"), schema, sourceKind: "survey" });
  const rows = new Map(reader.rows(schema).map((r) => [r.sku, r]));
  const at = (sku: string, f: string) => reader.box(schema, rows.get(sku)!._reading_id as number, f);
  // "$0.42" sits inside the line "Source: ... | Price: $0.42 each (list) | Lead time: 5 days", under the item's own line.
  const price = at("BW-1003", "unit_price")!, lead = at("BW-1003", "lead_time")!;
  assert.deepEqual([price.box.by, lead.box.by, price.page.pageNo], ["below key", "below key", 1]);
  assert.ok(price.box.x < lead.box.x && Math.abs(price.box.y - lead.box.y) < 1);
  // The addendum's quote, written as a sentence on page 2.
  const late = at("BW-1005", "unit_price")!;
  assert.deepEqual([late.page.pageNo, rows.get("BW-1005")!.unit_price__raw], [2, "nine cents each, net"]);
  // A sheet has cells, not boxes.
  await reader.read({ file: join(FILES, "8-price-update.csv"), schema });
  const csv = reader.rows(schema).find((r) => r.sku === "QH-0303")!;
  assert.equal(reader.box(schema, csv._reading_id as number, "unit_price"), null);
  reader.close();
});

test("task 063: a PDF locked by a password, and a PDF cut off part way, each say what is wrong in one sentence; one that only limits printing is read", async () => {
  const PDFDocument = (await import("pdfkit")).default;
  const { fileText } = await import("../src/text");
  const make = (opts: object) => new Promise<Buffer>((ok) => { const d = new PDFDocument(opts); const parts: Buffer[] = []; d.on("data", (c: Buffer) => parts.push(c)); d.on("end", () => ok(Buffer.concat(parts))); d.text("A made-up price list. BW-1 Bolt $1.00, and enough words to be a page of text."); d.end(); });
  await assert.rejects(fileText("locked.pdf", await make({ userPassword: "made-up" })), /"locked.pdf" is protected by a password, so it cannot be opened\. Open it yourself, save a copy with no password/);
  await assert.rejects(fileText("cut.pdf", (await make({})).subarray(0, 400)), /"cut.pdf" could not be read: the PDF seems damaged/);
  // A PDF with an owner's password only (it may be opened by anyone, and limits printing or copying) is read like any other.
  assert.match((await fileText("limited.pdf", await make({ ownerPassword: "made-up", permissions: { printing: "highResolution" } }))).text, /A made-up price list/);
  // Through a read: nothing stored, and the sentence reaches the user.
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({ file: { name: "locked.pdf", bytes: await make({ userPassword: "made-up" }) }, schema });
  assert.deepEqual([r.status, reader.runs().length], ["failed", 0]);
  assert.match(r.message, /locked.pdf was not read: "locked.pdf" is protected by a password/);
  reader.close();
});

test("task 064: what is typed into a fillable PDF's fields is read from the fields, by name, and can be boxed", async () => {
  const PDFDocument = (await import("pdfkit")).default;
  const { fileText } = await import("../src/text");
  const { pdfFormFields } = await import("../src/pdfwords");
  const { pagesOf } = await import("../src/pages");
  const bytes = await new Promise<Buffer>((ok) => {
    const d = new PDFDocument({ size: "LETTER", margin: 48 }); const parts: Buffer[] = []; d.on("data", (c: Buffer) => parts.push(c)); d.on("end", () => ok(Buffer.concat(parts)));
    d.font("Helvetica"); d.initForm(); d.fontSize(12).text("Made-up inspection form, with enough words to be a page", 48, 48);
    d.fontSize(9).text("Tag", 48, 90); d.formText("tag", 120, 86, 150, 16, { value: "P-101" });
    d.text("Reading (bar)", 48, 116); d.formText("reading", 120, 112, 150, 16, { value: "6.2" });
    d.text("Passed", 48, 142); d.formCheckbox("passed", 120, 138, 12, 12, { value: "Yes", defaultValue: "Yes" });
    d.text("Notes", 48, 168); d.formText("notes", 120, 164, 300, 16, {});
    d.end();
  });
  const fields = await pdfFormFields(bytes);
  assert.deepEqual(fields.map((f) => [f.name, f.kind, f.value]), [["tag", "text", "P-101"], ["reading", "text", "6.2"], ["passed", "tick", "ticked"], ["notes", "text", ""]]);
  // The tag's field sits where the file's maker put it: 120 points from the left, 86 from the top.
  assert.deepEqual([Math.round(fields[0].x), Math.round(fields[0].y), Math.round(fields[0].w)], [120, 86, 150]);
  const { text, notes } = await fileText("form.pdf", bytes);
  const page = pagesOf(text)[0].text;
  assert.ok(page.endsWith("Form fields on this page, as filled in:\ntag: P-101\nreading: 6.2\npassed: ticked\nnotes: (left blank)"), page);
  assert.deepEqual(notes, ["this PDF is a form with 4 fields, 1 of them left blank; what was typed into them was read from the fields themselves"]);
  // A PDF with no form is as it was: no fields, no note.
  const plain = await fileText("1.pdf", readFileSync(join(FILES, "1-price-list-brindlewick.pdf")));
  assert.deepEqual([(await pdfFormFields(readFileSync(join(FILES, "1-price-list-brindlewick.pdf")))).length, plain.notes, plain.text.includes("Form fields")], [0, undefined, false]);
  // What was typed is a run on the page, so a value read from a field can be boxed where the field is.
  const [runs] = await pdfRuns(bytes);
  const box = boxOf(runs, "6.2", "P-101")!;
  assert.deepEqual([Math.round(box.x), Math.round(box.y), box.by], [120, 112, "below key"]);
});
