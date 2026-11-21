import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { openReader, standInModel } from "../src/index";
import { pagesOf } from "../src/pages";
import { fileText, shownNumber, workbookRead } from "../src/text";
import { PARTS, tmp } from "./helpers";

/** A made-up workbook with everything a real one hides in it. */
async function awkward(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("Parts");
  s.addRow(["Made-up parts list"]); // 1
  s.mergeCells("A1:F1");
  s.addRow(["Group", "Code", "Cost", "Qty", "Line total", "Margin"]); // 2
  s.addRow(["Fixings", "A-1", 1.5, 4, { formula: "C3*D3", result: 6 }, 0.2]); // 3
  s.addRow(["", "A-2", 1204.5, "12", { formula: "C4*D4" }, 0.125]); // 4: quantity kept as text; a formula with no stored result
  s.addRow(["", "A-3", 0.75, 2, { formula: "C5*D5", result: 1.5 }, 0.3]); // 5
  s.addRow(["Tools", "T-1", 64, 1, 64, 0.4]); // 6
  s.addRow(["Checked on", new Date(Date.UTC(2026, 9, 15))]); // 7
  s.mergeCells("A3:A5"); // the group, merged down its three items
  for (const r of [3, 4, 5, 6]) {
    s.getCell(`C${r}`).numFmt = "$#,##0.00";
    s.getCell(`F${r}`).numFmt = "0.0%";
  }
  s.getRow(5).hidden = true;
  s.getColumn(6).hidden = true;
  const h = wb.addWorksheet("Old prices");
  h.state = "hidden";
  h.addRow(["Code", "Cost"]);
  h.addRow(["A-1", 1.4]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("tasks 042 and 043: a number is given as the sheet shows it, for the plain formats; any other format gives the number", () => {
  assert.deepEqual(
    [
      shownNumber(1204.5, "$#,##0.00"),
      shownNumber(0.2, "0%"),
      shownNumber(0.125, "0.0%"),
      shownNumber(1234567, "#,##0"),
      shownNumber(-3.14159, "0.00"),
      shownNumber(5, "£0.00"),
    ],
    ["$1,204.50", "20%", "12.5%", "1,234,567", "-3.14", "£5.00"],
  );
  assert.deepEqual(
    [
      shownNumber(1.5, undefined),
      shownNumber(1.5, "General"),
      shownNumber(1.5, "0.00E+00"),
      shownNumber(1.5, "# ?/?"),
      shownNumber(45000, "yyyy-mm-dd"),
      shownNumber(2, '"qty "0'),
    ],
    ["1.5", "1.5", "1.5", "1.5", "45000", "2"],
  );
  assert.equal(shownNumber(7, '0.00" kg"'), "7");
});

test("tasks 039 to 043: merged down, merged across, formulas, hidden rows, columns and sheets, numbers kept as text, a date", async () => {
  const { sheets, notes } = await workbookRead(await awkward());
  const [parts, old] = sheets;
  const row = (n: number) => parts.rows.find((r) => r.n === n)!.cells;
  // Merged across: the title once. Merged down: the group on each of the three rows it covers.
  assert.deepEqual(row(1), ["Made-up parts list"]);
  assert.deepEqual([row(3)[0], row(4)[0], row(5)[0], row(6)[0]], ["Fixings", "Fixings", "Fixings", "Tools"]);
  // As the sheet shows them: a currency, a percent. A formula's stored result; a formula with none reads as empty.
  assert.deepEqual(row(3), ["Fixings", "A-1", "$1.50", "4", "6", "20.0%"]);
  assert.deepEqual(row(4), ["Fixings", "A-2", "$1,204.50", "12", "", "12.5%"]);
  assert.deepEqual(row(7), ["Checked on", "2026-10-15"]);
  // The hidden sheet is read like any other.
  assert.deepEqual(
    old.rows.map((r) => r.cells),
    [
      ["Code", "Cost"],
      ["A-1", "1.4"],
    ],
  );
  const said = notes.join("\n");
  for (const part of [
    "the cell A3 is merged down the rows 4 to 5; its value is given to each of them, as the sheet states",
    'the sheet "Parts" has hidden rows that were read like any other: 5',
    "hidden columns that were read like any other: F",
    'the sheet "Old prices" is hidden in the workbook',
    "has 3 formula cells (the first is E3); the result the sheet stored was read, never worked out again",
    "1 formula cell has no stored result and reads as empty: E4",
    "1 cell holds a number kept as text (the first is D4)",
  ])
    assert.ok(said.includes(part), `${part}\n--- in ---\n${said}`);
  // The title merged across is not said to be carried anywhere.
  assert.ok(!said.includes("A1 is merged down"));
});

test("tasks 039 to 041: what the workbook has to say about itself is on the read, and the merged-down group reaches every row", async () => {
  const bytes = await awkward();
  const { text, notes } = await fileText("awkward.xlsx", bytes);
  assert.deepEqual(
    pagesOf(text).map((p) => p.label),
    ["Parts", "Old prices"],
  );
  assert.equal(notes!.length, 7);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const columns = {
    sku: "Code",
    price: "Cost",
    qty: "Qty",
    grade: { heading: "Group", values: { Fixings: "a", Tools: "b" } },
  };
  // With nothing said about what a code looks like, the footer line (a label and a date, under Group and Code) is taken for a row. The read cannot know better.
  const loose = await reader.read({
    file: { name: "awkward.xlsx", bytes },
    schema: PARTS,
    map: { schema: "parts", sheet: "Parts", columns },
  });
  assert.deepEqual(
    loose.rows.map((x) => x.cells.sku.value),
    ["A-1", "A-2", "A-3", "T-1", "2026-10-15"],
  );
  // The user says what a code looks like, and the line is passed over and named.
  const r = await reader.read({
    file: { name: "awkward.xlsx", bytes },
    schema: PARTS,
    map: { schema: "parts", sheet: "Parts", keyPattern: "^[A-Z]-[0-9]+$", columns },
  });
  assert.equal(r.status, "saved");
  assert.deepEqual(
    r.rows.map((x) => [
      x.cells.sku.value,
      x.cells.price.value,
      x.cells.price.raw,
      x.cells.qty.value,
      x.cells.grade.value,
      x.cells.grade.cell,
    ]),
    [
      ["A-1", 1.5, "$1.50", 4, "a", "A3"],
      ["A-2", 1204.5, "$1,204.50", 12, "a", "A4"],
      ["A-3", 0.75, "$0.75", 2, "a", "A5"],
      ["T-1", 64, "$64.00", 1, "b", "A6"],
    ],
  );
  // The file's own notes come first among the flags; the line that is not a row is named after them.
  assert.match(r.flags[0], /hidden rows|merged down|hidden columns|formula/);
  assert.equal(r.flags.filter((f) => f.includes("merged down")).length, 1);
  assert.ok(r.flags.some((f) => f.includes("line 7 is not a row (its key cell does not fit the map's pattern)")));
  const bad = await reader.read({
    file: { name: "awkward.xlsx", bytes },
    schema: PARTS,
    map: { schema: "parts", sheet: "Parts", keyPattern: "([", columns },
  });
  assert.match(bad.message, /keyPattern "\(\[" is not a pattern that can be used/);
  reader.close();
});

test("task 046, the part that is done: a row is found by its key through an index, so a large file does not search the table once per row", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const csv = ["code,cost", ...Array.from({ length: 3000 }, (_, i) => `MU-${i + 1},${(i % 97) / 10 + 0.5}`)].join("\n");
  const t0 = Date.now();
  const r = await reader.read({
    file: { name: "many.csv", bytes: Buffer.from(csv) },
    schema: PARTS,
    map: { schema: "parts", columns: { sku: "code", price: "cost" } },
  });
  assert.deepEqual([r.status, r.rows.length, reader.rows(PARTS).length], ["saved", 3000, 3000]);
  const indexes = (reader.store.db.prepare("PRAGMA index_list(rows_parts)").all() as Array<{ name: string }>).map(
    (i) => i.name,
  );
  assert.ok(indexes.includes("rows_parts_key"), indexes.join(", "));
  const plan = (
    reader.store.db.prepare("EXPLAIN QUERY PLAN DELETE FROM rows_parts WHERE _key = ?").all("x") as Array<{
      detail: string;
    }>
  )
    .map((p) => p.detail)
    .join(" ");
  assert.match(plan, /USING INDEX rows_parts_key/);
  // Generous on purpose: before the index this took tens of seconds at this size on a busy machine; with it, well under one.
  assert.ok(Date.now() - t0 < 20_000, `${Date.now() - t0} ms`);
  reader.close();
});

test("task 051: the worked example. Twelve suppliers' lists in twelve layouts become one table, with no model", async () => {
  const { run } = await import("../docs/examples/twelve-suppliers/run.mts");
  const { reads, rows, conflicts, history } = await run(null);
  assert.equal(reads.length, 12);
  assert.ok(
    reads.every((r) => r.status === "saved" && r.usage.calls === 0),
    reads
      .filter((r) => r.status !== "saved")
      .map((r) => r.message)
      .join("\n"),
  );
  assert.deepEqual([rows.length, reads.reduce((n, r) => n + r.rows.length, 0)], [14, 64]);
  assert.equal(new Set(reads.map((r) => r.file)).size, 12);
  const by = new Map(rows.map((r) => [r.sku, r]));
  // The newest list that states a price shows; a field it leaves out comes from an older list, and says which.
  const bolt = by.get("IC-1001")!;
  assert.deepEqual(
    [
      bolt.unit_price,
      bolt.unit_price__file,
      bolt.unit_price__cell,
      bolt.weight,
      bolt.weight__file !== bolt.unit_price__file,
    ],
    [0.27, "pindlewood-fixings.csv", "C2", 1.9, true],
  );
  // One item across the four suppliers that list it, newest first.
  assert.deepEqual(
    history.map((h) => [h.observed_on, (h.cells as Record<string, { value: unknown }>).unit_price.value]),
    [
      ["2026-10-28", 0.27],
      ["2026-10-15", 0.28],
      ["2026-10-01", 0.32],
      ["2026-09-01", 0.3],
    ],
  );
  // Pounds became kilograms, and the printed figure is kept.
  const washer = by.get("IC-1003")!;
  assert.deepEqual([washer.weight, washer.weight__unit, washer.weight__raw], [1.088622, "kg", "2.4"]);
  // "Call for quote" is one supplier's reading with no price; the table shows another supplier's price, and the words are still on file.
  const quoted = reads
    .find((r) => r.supplier === "Harrowfield Trade Counter")!
    .rows.find((r) => r.cells.unit_price.raw === "Call for quote")!;
  assert.equal(quoted.cells.unit_price.value, null);
  assert.equal(typeof by.get(String(quoted.cells.sku.value))!.unit_price, "number");
  assert.ok(conflicts.length > 20 && conflicts.every((c) => c.kind === "across_files"));
});

test("two different files with one name are told apart: the second is kept under a numbered name, and each value names its own file", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const m = { schema: "parts", columns: { sku: "code", price: "cost" } };
  const read = (text: string, name = "prices.csv") =>
    reader.read({
      file: { name, bytes: Buffer.from(text) },
      schema: PARTS,
      map: { ...m, reportDate: text.includes("A-2") ? "2026-11-01" : "2026-10-01" },
    });
  const october = await read("code,cost\nA-1,1.00\n");
  const november = await read("code,cost\nA-1,1.20\nA-2,3.00\n");
  assert.equal(october.flags.filter((f) => f.includes("already on file")).length, 0);
  assert.ok(
    november.flags[0].includes(
      'another file named "prices.csv" is already on file with other contents; this one is kept as "prices (2).csv"',
    ),
    november.flags.join("\n"),
  );
  const rows = new Map(reader.rows(PARTS).map((r) => [r.sku, r]));
  assert.deepEqual(
    [rows.get("A-1")!.price, rows.get("A-1")!.price__file, rows.get("A-2")!.price__file],
    [1.2, "prices (2).csv", "prices (2).csv"],
  );
  // Each name opens its own page.
  assert.ok(
    reader.store.pageText("prices.csv", 1)!.includes("1.00") &&
      reader.store.pageText("prices (2).csv", 1)!.includes("1.20"),
  );
  assert.deepEqual(
    reader.conflicts(PARTS).map((c) => [c.shown.file, c.other.file]),
    [["prices (2).csv", "prices.csv"]],
  );
  // The same bytes again, under any name, are the same document: no third name is made.
  const again = await read("code,cost\nA-1,1.20\nA-2,3.00\n", "renamed.csv");
  assert.match(again.message, /read before/);
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM documents").get() as { n: number }).n, 2);
  // A third file of that name.
  await read("code,cost\nA-9,9.00\n");
  assert.deepEqual(
    (
      reader.store.db.prepare("SELECT name, given_name FROM documents ORDER BY id").all() as Array<{
        name: string;
        given_name: string;
      }>
    ).map((d) => [d.name, d.given_name]),
    [
      ["prices.csv", "prices.csv"],
      ["prices (2).csv", "prices.csv"],
      ["prices (3).csv", "prices.csv"],
    ],
  );
  reader.close();
});

test("a very small file is still a file: three cells of a CSV are read, and only an empty file holds no text", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const tiny = await reader.read({
    file: { name: "tiny.csv", bytes: Buffer.from("code,cost\nA,1\n") },
    schema: PARTS,
    map: { schema: "parts", columns: { sku: "code", price: "cost" } },
  });
  assert.deepEqual([tiny.status, tiny.rows.length], ["saved", 1]);
  const empty = await reader.read({ file: { name: "empty.csv", bytes: Buffer.from(" \n ") }, schema: PARTS });
  assert.match(empty.message, /holds no text/);
  reader.close();
});
