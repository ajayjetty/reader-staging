import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Model } from "../src/extract";
import { loadGolden, runEval, scorecardMarkdown } from "../src/eval";
import { openReader, standInModel } from "../src/index";
import { cellValue, dayOf, parseMap, readByMap } from "../src/mapread";
import { pagesOf } from "../src/pages";
import { csvLines } from "../src/rowCells";
import { loadSchema } from "../src/schema";
import { score } from "../src/score";
import { fakeModel, FILES, line, PARTS, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const one = (text: string) => pagesOf(text);
const field = (n: string) => PARTS.fields.find((f) => f.name === n)!;
const map = (m: Record<string, unknown>) => parseMap({ schema: "parts", ...m }, PARTS);

test("task 044: a day is read by the one format the map names, and by no other", () => {
  assert.deepEqual(
    [
      dayOf("2026-03-09"),
      dayOf("3/9/2026", "MM/DD/YYYY"),
      dayOf("3/9/2026", "DD/MM/YYYY"),
      dayOf("9 March 2026", "D MMMM YYYY"),
      dayOf("Mar 9, 2026", "MMM D, YYYY"),
    ],
    ["2026-03-09", "2026-03-09", "2026-09-03", "2026-03-09", "2026-03-09"],
  );
  assert.deepEqual(
    [dayOf("3/9/2026"), dayOf("9 Marzo 2026", "D MMMM YYYY"), dayOf("soon", "MMM D, YYYY")],
    [null, null, null],
  );
});

test("task 044: a cell is typed by its field and the map, or kept as words with no value; nothing is guessed", () => {
  const v = (f: string, col: Record<string, unknown>, cell: string) =>
    cellValue(field(f), col, cell, 1) as { value: unknown; unit: string | null; raw: string } | undefined;
  assert.equal(v("price", {}, "  "), undefined);
  assert.deepEqual(
    [
      v("price", {}, "$1,204.50")!.value,
      v("price", {}, "$1,204.50")!.unit,
      v("price", {}, "TBD")!.value,
      v("price", {}, "TBD")!.raw,
    ],
    [1204.5, "usd_per_each", null, "TBD"],
  );
  assert.deepEqual([v("weight", { unit: "lbs" }, "3.5")!.unit, v("weight", {}, "3.5")!.unit], ["lbs", "kg"]);
  // A unit word after the number is read only when the map lists it.
  const words = { unitWords: { kg: "kg", lb: "lbs" } };
  assert.deepEqual(
    [
      v("weight", words, "2.2 lb")!.value,
      v("weight", words, "2.2 lb")!.unit,
      v("weight", words, "2.2 stone")!.value,
      v("weight", words, "3")!.value,
    ],
    [2.2, "lbs", null, null],
  );
  assert.deepEqual(
    [
      v("stocked", { yes: ["Yes"], no: ["No"] }, "Yes")!.value,
      v("stocked", { yes: ["Y"], no: ["N"] }, "N")!.value,
      v("stocked", { yes: ["Y"], no: ["N"] }, "Yes")!.value,
      v("stocked", { yes: ["Yes"], no: ["No"] }, "limited")!.value,
      // No words given: code has no list of its own, so even "Yes" is kept as words.
      v("stocked", {}, "Yes")!.value,
    ],
    [true, false, null, null, null],
  );
  assert.deepEqual(
    [
      v("grade", {}, "B")!.value,
      v("grade", { values: { Premium: "a" } }, "premium")!.value,
      v("grade", {}, "Z")!.value,
    ],
    ["b", "a", null],
  );
  assert.deepEqual(
    [v("seen", { dateFormat: "MM/DD/YYYY" }, "10/15/2026")!.value, v("seen", {}, "10/15/2026")!.value],
    ["2026-10-15", null],
  );
});

test("task 044: the row of headings is found wherever it sits; lines that are not rows are passed over and named", () => {
  const text =
    "Parts of the week\n\nCode\tWhat\tCost\tKilos\nGROUP A\nA-1\tBolt\t1.50\t2\nA-2\tNut\tcall us\t\n\tGroup count: 2\nGROUP B\nB-1\tPin\t0.20\t0.5\nTotal: 3";
  const got = readByMap(
    PARTS,
    map({
      columns: { sku: "code", price: "Cost", weight: "Kilos" },
      sections: { field: "grade", values: { "GROUP A": "a", "GROUP B": "b" } },
    }),
    one(`# Sheet: S\n${text}`),
    "p.xlsx",
  );
  const rows = got.rows as Array<Record<string, { value: unknown; raw: string }>>;
  assert.deepEqual(
    rows.map((r) => [r.sku.value, r.price.value, r.price.raw, r.weight?.value, r.grade.value]),
    [
      ["A-1", 1.5, "1.50", 2, "a"],
      ["A-2", null, "call us", undefined, "a"],
      ["B-1", 0.2, "0.20", 0.5, "b"],
    ],
  );
  // The line numbers are the sheet's own rows.
  assert.deepEqual(
    got.notes.filter((n) => n.includes("is not a row")).map((n) => n.split(" and was")[0]),
    ["line 7 is not a row (its key column is empty)", "line 10 is not a row (only its key column is filled)"],
  );
  // A heading the map names that the file does not have: said, with which one.
  assert.match(
    readByMap(PARTS, map({ columns: { sku: "Code", price: "Price" } }), one(`# Sheet: S\n${text}`), "p.xlsx").why!,
    /not found anywhere: "price"/,
  );
  assert.match(
    readByMap(PARTS, map({ sheet: "Other", columns: { sku: "Code" } }), one(`# Sheet: S\n${text}`), "p.xlsx").why!,
    /no sheet named "Other" \(it has S\)/,
  );
  assert.match(
    readByMap(
      PARTS,
      map({ columns: { sku: "Code" } }),
      [
        { pageNo: 1, text: "a" },
        { pageNo: 2, text: "b" },
      ],
      "p.pdf",
    ).why!,
    /cannot be told apart by code/,
  );
});

test("task 044: separators, a fixed-width table with an empty cell, a file with no headings, and facts printed once above the table", () => {
  const csv = readByMap(
    PARTS,
    map({ separator: ";", columns: { sku: "code", price: "cost" } }),
    one('code;cost\n"A;1";2,50\nB-1;3.00'),
    "p.csv",
  ).rows as Array<Record<string, { value: unknown }>>;
  assert.deepEqual(
    csv.map((r) => [r.sku.value, r.price.value]),
    [
      ["A;1", null],
      ["B-1", 3],
    ],
  );
  // Fixed width: the empty cost in the first row does not pull the weight into its place.
  const fixed =
    "Seen: 9 March 2026\n\nCode   What        Cost   Kilos\nA-1    Bolt               2\nA-2    Long nut    1.25   0.5\n";
  const fx = readByMap(
    PARTS,
    map({
      separator: "fixed",
      columns: { sku: "Code", price: "Cost", weight: "Kilos" },
      shared: { seen: { label: "Seen", dateFormat: "D MMMM YYYY" } },
    }),
    one(fixed),
    "p.txt",
  ).rows as Array<Record<string, { value: unknown } | undefined>>;
  assert.deepEqual(
    fx.map((r) => [r.sku!.value, r.price?.value, r.weight!.value, r.seen!.value]),
    [
      ["A-1", undefined, 2, "2026-03-09"],
      ["A-2", 1.25, 0.5, "2026-03-09"],
    ],
  );
  const bare = readByMap(
    PARTS,
    map({ firstRow: 2, counted: "qty", columns: { sku: { column: 1 }, price: { column: 3 } } }),
    one("A title line, not a row\nA-1,Bolt,1.50\nB-1,Pin,0.20"),
    "p.csv",
  ).rows as Array<Record<string, { value: unknown }>>;
  assert.deepEqual(
    bare.map((r) => [r.sku.value, r.price.value, r.qty.value]),
    [
      ["A-1", 1.5, 1],
      ["B-1", 0.2, 2],
    ],
  );
  const lost = readByMap(
    PARTS,
    map({ columns: { sku: "Code", price: "Cost" }, shared: { seen: "Printed on" } }),
    one("Code,Cost\nA-1,1"),
    "p.csv",
  );
  assert.match(lost.notes[0], /"Printed on:" was not found above the table; seen is not stated/);
});

test("task 044: a map that cannot be used says why", () => {
  assert.throws(() => map({ columns: { nope: "X" } }), /names "nope", which is no field of parts/);
  assert.throws(
    () => parseMap({ schema: "other", columns: { sku: "X" } }, PARTS),
    /for the schema "other", not "parts"/,
  );
  assert.throws(
    () => map({ columns: { sku: { heading: "X", column: 1 } } }),
    /by its heading or by its place, one of the two/,
  );
  assert.throws(
    () => map({ columns: { sku: { column: 1 }, price: "Cost" } }),
    /by heading or by place, not some of each/,
  );
  assert.throws(() => map({ columns: { sku: "X" }, guess: true }), /cannot be used/);
});

test("task 044: a read by map makes no model call, keeps no parser, and goes through the same check, save and conflicts as any read", async () => {
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows: line("A", 1), calls }) });
  const schema = loadSchema("price_list");
  const m = JSON.parse(readFileSync(join(ROOT, "examples", "maps", "2-stock-export-quorrin.map.json"), "utf8"));
  const r = await reader.read({
    file: join(FILES, "2-stock-export-quorrin.xlsx"),
    schema,
    sourceKind: "supplier_sheet",
    map: m,
  });
  assert.deepEqual([r.status, r.rows.length, calls.sandbox, r.usage.calls, r.cacheHit], ["saved", 8, 0, 0, false]);
  assert.equal(reader.runs()[0].model, "column map (no model)");
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM parsers").get() as { n: number }).n, 0);
  // Against the answer key: everything right, the pounds in kilograms, "TBD" kept as words, the section rows giving the category.
  const key = JSON.parse(readFileSync(join(ROOT, "examples", "keys", "2-stock-export-quorrin.xlsx.key.json"), "utf8"));
  const s = score(schema, key, reader.store.readingsOfRun(r.runId!));
  assert.deepEqual([s.wrong, s.missed, s.invented, s.keptRaw], [0, 0, 0, 1]);
  assert.equal(r.flags.filter((f) => f.includes("was passed over")).length, 4);
  // The CSV of the same day disagrees with the sheet on one price: recorded, as with any two reads.
  const c = await reader.read({
    file: join(FILES, "8-price-update.csv"),
    schema,
    sourceKind: "supplier_sheet",
    map: JSON.parse(readFileSync(join(ROOT, "examples", "maps", "8-price-update.map.json"), "utf8")),
  });
  assert.deepEqual([c.status, c.conflicts.map((x) => [x.rowKey, x.field])], ["saved", [["qh-0101", "unit_price"]]]);
  // A PDF cannot be read by a map, and says so.
  const pdf = await reader.read({ file: join(FILES, "1-price-list-brindlewick.pdf"), schema, map: m });
  assert.match(pdf.message, /The column map could not read "1-price-list-brindlewick.pdf"/);
  reader.close();
});

test("task 044: the golden sheets, CSVs and text tables read by their maps; the committed scorecard is what a fresh run gives", async () => {
  const cases = loadGolden(join(ROOT, "eval", "golden")).filter((c) => c.map != null);
  assert.equal(cases.length, 24);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const card = await runEval(reader, cases, undefined, { byMap: true });
  reader.close();
  assert.deepEqual([card.totals.wrong, card.totals.invented, card.totals.missed, card.totals.failed], [0, 0, 0, 0]);
  assert.equal(
    scorecardMarkdown(card),
    readFileSync(join(ROOT, "eval", "scorecards", "column-map.md"), "utf8"),
    "the column-map scorecard changed: run npm run eval -- --by-map, and say why in the commit",
  );
});

test("task 027: the gate bites. A reader that gets one thing wrong, or invents one value, no longer gives the committed scorecard", async () => {
  const { REPORT_FILE, ROWS_FILE } = await import("../src/handback");
  // Units are not scored for a read by map (there the user states them), so they are not here either.
  const cases = loadGolden(join(ROOT, "eval", "golden"))
    .filter((c) => c.map != null)
    .map((c) => ({ ...c, key: { ...c.key, units: undefined } }));
  const committed = readFileSync(join(ROOT, "eval", "scorecards", "column-map.md"), "utf8");
  // A reader broken on purpose: it reads by each case's map, then spoils what it hands back.
  const broken = (
    spoil: (row: Record<string, { value: unknown; raw?: string } | undefined>, schema: string) => void,
  ) => ({
    name: "broken on purpose",
    sandbox: async (a: Parameters<Model["sandbox"]>[0]) => {
      const c = cases.find((x) => x.schema.name === a.schema.name && a.file.bytes.equals(readFileSync(x.file)))!;
      const got = readByMap(a.schema, parseMap(c.map, c.schema), a.pages, a.file.name);
      const rows = got.rows.map((r) => {
        const row = JSON.parse(JSON.stringify(r));
        spoil(row, a.schema.name);
        return JSON.stringify(row);
      });
      const round = { round: 1, started_at: 0, ended_at: 0, unparsed_lines: 0, pages_with_zero_rows: [] };
      const report = {
        pages: a.pages.length,
        report_date: parseMap(c.map, c.schema).reportDate ?? null,
        stated_rows: got.statedRows ?? null,
        flagged_pages: [],
        notes: got.notes,
        rounds: [{ ...round, extracted_rows: rows.length, failures: 0 }],
        ...(rows.length ? {} : { no_rows: true }),
      };
      return {
        callMs: 0,
        files: [
          { name: ROWS_FILE, text: rows.join("\n") },
          { name: REPORT_FILE, text: JSON.stringify(report) },
          { name: "parser.py", text: "# by map" },
        ],
      };
    },
    page: async () => '{"no_rows": true}',
  });
  const run = async (spoil: Parameters<typeof broken>[0]) => {
    const reader = await openReader({ dataDir: tmp(), model: broken(spoil) });
    const card = await runEval(reader, cases);
    reader.close();
    // The harness is a model, so it keeps parsers, and two golden sheets share a row of headings; a read by map keeps none. That column is set aside.
    return { ...card, model: "column map (no model)", cases: card.cases.map((c) => ({ ...c, cacheHit: false })) };
  };
  // 1. It fills every blank price with a number: the worst fault, an invented value.
  const inventing = await run((row, schema) => {
    if (schema === "price_list" && (!row.unit_price || row.unit_price.value == null))
      row.unit_price = { value: 1, unit: "usd_per_each", raw: "1" } as never;
  });
  assert.ok(inventing.totals.invented > 0);
  assert.notEqual(scorecardMarkdown(inventing), committed);
  // 2. It rounds every quantity up by one.
  const wrong = await run((row) => {
    if (row.quantity && typeof row.quantity.value === "number") row.quantity.value = row.quantity.value + 1;
  });
  assert.ok(wrong.totals.wrong > 0 && wrong.totals.invented === 0);
  assert.notEqual(scorecardMarkdown(wrong), committed);
  // 3. Left alone, the same harness gives the committed card: the difference above is the fault, not the harness.
  assert.equal(scorecardMarkdown(await run(() => undefined)), committed);
});

test("task 047: CSV dialects. A byte-order mark, an older Windows encoding, UTF-16, and a line break inside a quoted cell", async () => {
  const { textOfBytes, fileText } = await import("../src/text");
  const { rowsOf } = await import("../src/rowCells");
  // The byte-order mark is not part of the first heading.
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("code,cost\nA-1,2\n")]);
  assert.ok((await fileText("b.csv", bom)).text.startsWith("code,cost"));
  // A file saved in Windows-1252: "Café" with one byte for the e-acute, which is not sound UTF-8.
  assert.deepEqual(textOfBytes(Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x2c, 0x31])), {
    text: "Café,1",
    readAs: "Windows-1252",
  });
  assert.deepEqual(textOfBytes(Buffer.from("Café,1", "utf8")), { text: "Café,1", readAs: "UTF-8" });
  assert.equal(textOfBytes(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("a,b", "utf16le")])).text, "a,b");
  // Reading a file as Windows-1252 is a choice the file did not ask for, so the read says it; a UTF-8 file says nothing.
  assert.match(
    (await fileText("old.csv", Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x2c, 0x31]))).notes![0],
    /not UTF-8 and does not say what it is; it was read as Windows-1252/,
  );
  assert.equal((await fileText("new.csv", Buffer.from("Café,1", "utf8"))).notes, undefined);
  // A quoted cell that holds a line break is one cell of one row; the row is numbered by the line it starts on.
  const text = 'code,what,cost\nA-1,"Bolt,\nlong, with a ""quoted"" word",1.50\nB-1,Pin,0.20\n';
  assert.deepEqual(
    csvLines(text)
      .filter((l) => l.text)
      .map((l) => l.line),
    [1, 2, 4],
  );
  assert.deepEqual(rowsOf(text)[1], ["A-1", 'Bolt,\nlong, with a "quoted" word', "1.50"]);
  // A quote in the middle of a cell (24" clear) opens nothing; a quote opened and never closed loses nothing.
  assert.deepEqual(rowsOf('A,24" clear,1\nB,x,2').length, 2);
  assert.deepEqual(
    csvLines('A,"never closed\nB,2').map((l) => l.text),
    ['A,"never closed\nB,2'],
  );
  // Through the map reader: the cell with the line break is read whole, and the next row is still a row.
  const rows = readByMap(PARTS, map({ columns: { sku: "code", price: "cost" } }), one(text), "p.csv").rows as Array<
    Record<string, { value: unknown }>
  >;
  assert.deepEqual(
    rows.map((r) => [r.sku.value, r.price.value]),
    [
      ["A-1", 1.5],
      ["B-1", 0.2],
    ],
  );
  const semi = readByMap(
    PARTS,
    map({ separator: "\t", columns: { sku: "code", price: "cost" } }),
    one("code\tcost\nA-1\t1,250.00"),
    "p.tsv",
  ).rows as Array<Record<string, { value: unknown }>>;
  assert.equal(semi[0].price.value, 1250);
});

test("task 037: each sheet of a workbook is a page of its own, and a value says which sheet it is from", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const { fileText } = await import("../src/text");
  const { summarizeSheets } = await import("../src/sheetSummary");
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Cover").addRow(["Made-up parts, three sheets"]);
  const east = wb.addWorksheet("East");
  east.addRow(["Code", "Cost"]);
  east.addRow(["E-1", 1.5]);
  east.addRow(["E-2", 2.5]);
  const west = wb.addWorksheet("West");
  west.addRow(["Code", "Cost"]);
  west.addRow(["W-1", 9]);
  wb.addWorksheet("Empty");
  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const { text } = await fileText("three.xlsx", bytes);
  const pages = pagesOf(text);
  // The sheet with nothing in it is no page.
  assert.deepEqual(
    pages.map((p) => [p.pageNo, p.label]),
    [
      [1, "Cover"],
      [2, "East"],
      [3, "West"],
    ],
  );
  // The count of every row by code is not thrown by the page lines.
  assert.match(summarizeSheets("three.xlsx", text)!, /Sheet "East": 2 rows under its first row/);
  assert.ok(!summarizeSheets("three.xlsx", text)!.includes(" of 3 --"));
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const m = (sheet: string) => ({ schema: "parts", sheet, columns: { sku: "Code", price: "Cost" } });
  const westRead = await reader.read({ file: { name: "three.xlsx", bytes }, schema: PARTS, map: m("West") });
  assert.deepEqual(
    westRead.rows.map((r) => [r.cells.sku.value, r.cells.sku.page, r.page]),
    [["W-1", 3, 3]],
  );
  assert.deepEqual(reader.store.pageOf("three.xlsx", 3)!.label, "West");
  assert.ok(
    reader.store.pageOf("three.xlsx", 3)!.text.includes("W-1") &&
      !reader.store.pageOf("three.xlsx", 3)!.text.includes("E-1"),
  );
  const none = await reader.read({ file: { name: "three.xlsx", bytes }, schema: PARTS, map: m("North") });
  assert.match(none.message, /no sheet named "North" \(it has Cover, East, West\)/);
  reader.close();
  // A workbook with one sheet is one page, as before.
  assert.equal(
    pagesOf((await fileText("q.xlsx", readFileSync(join(FILES, "7-quote-merged-headers.xlsx")))).text).length,
    1,
  );
  // The example stock export has a second sheet of notes: two pages, the rows on the first.
  const stock = pagesOf((await fileText("s.xlsx", readFileSync(join(FILES, "2-stock-export-quorrin.xlsx")))).text);
  assert.deepEqual(
    stock.map((p) => p.label),
    ["Stock", "Notes"],
  );
});

test("task 038: a value read from a sheet or a CSV carries its cell, through the check, the store and the exports", async () => {
  const { addressOf, cellAddress, checkCell } = await import("../src/handback");
  assert.deepEqual(
    [addressOf(1, 1), addressOf(4, 9), addressOf(26, 2), addressOf(27, 3), addressOf(703, 1)],
    ["A1", "D9", "Z2", "AA3", "AAA1"],
  );
  assert.deepEqual(
    [
      cellAddress("d9"),
      cellAddress(" AB12 "),
      cellAddress("D0"),
      cellAddress("9D"),
      cellAddress("Stock!D9"),
      cellAddress(4),
    ],
    ["D9", "AB12", undefined, undefined, undefined, undefined],
  );
  // From a model: kept when it is an address, dropped when it is not, and never on a value that is not stated.
  const price = PARTS.fields.find((f) => f.name === "price")!;
  assert.equal(
    checkCell(price, { value: 2, unit: "usd_per_each", raw: "2", page: 1, cell: "c7" }, 1, "w", []).cell,
    "C7",
  );
  assert.equal(checkCell(price, { value: null, raw: "TBD", page: 1, cell: "C8" }, 1, "w", []).cell, "C8");
  assert.ok(
    !(
      "cell" in
      checkCell(price, { value: 2, unit: "usd_per_each", raw: "2", page: 1, cell: "third column" }, 1, "w", [])
    ),
  );
  assert.ok(!("cell" in checkCell(price, { value: null, raw: "Not stated", page: null, cell: "C9" }, 1, "w", [])));
  // By the column map, on the example stock sheet: the headings are on row 4, the first item on row 6.
  const schema = loadSchema("price_list");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const m = JSON.parse(readFileSync(join(ROOT, "examples", "maps", "2-stock-export-quorrin.map.json"), "utf8"));
  await reader.read({ file: join(FILES, "2-stock-export-quorrin.xlsx"), schema, map: m });
  const rows = new Map(reader.rows(schema).map((r) => [r.sku, r]));
  assert.deepEqual(
    [
      rows.get("QH-0101")!.sku__cell,
      rows.get("QH-0101")!.unit_price__cell,
      rows.get("QH-0301")!.unit_price__cell,
      rows.get("QH-0104")!.unit_price__cell,
      rows.get("QH-0104")!.unit_price__raw,
    ],
    ["A6", "D6", "D18", "D9", "TBD"],
  );
  // A cell the sheet leaves empty has no address; the category comes from a section row, not from a cell of the item's row.
  assert.deepEqual([rows.get("QH-0202")!.lead_time__cell, rows.get("QH-0101")!.category__cell], [null, null]);
  assert.ok(reader.export(schema, "csv").split("\n")[0].includes("unit_price__page,unit_price__cell,unit_price__file"));
  assert.equal(
    (JSON.parse(reader.export(schema, "json")) as Array<Record<string, { cell: string | null; value: unknown }>>).find(
      (r) => r.sku.value === "QH-0301",
    )!.weight.cell,
    "E18",
  );
  reader.close();
  // A CSV's cells are named the same way; a fixed-width text table has none.
  const csv = readByMap(
    PARTS,
    map({ columns: { sku: "code", price: "cost" } }),
    one("code,what,cost\nA-1,Bolt,1.50"),
    "p.csv",
  ).rows as Array<Record<string, { cell?: string }>>;
  assert.deepEqual([csv[0].sku.cell, csv[0].price.cell], ["A2", "C2"]);
  const fixed = readByMap(
    PARTS,
    map({ separator: "fixed", columns: { sku: "Code", price: "Cost" } }),
    one("Code   Cost\nA-1    1.50"),
    "p.txt",
  ).rows as Array<Record<string, { cell?: string }>>;
  assert.equal(fixed[0].sku.cell, undefined);
});

test("task 048: a total is never a row; the file's own count and totals are checked against the rows, and a difference is said", async () => {
  const sheet = (count: string, total: string) =>
    `code,what,cost,qty\nA-1,Bolt,1.50,4\nA-2,Nut,2.25,10\nA-3,Pin,ask,2\nTotal items: ${count},,,\nTotal,,${total},16\n`;
  const m = map({
    columns: { sku: "code", price: "cost", qty: "qty" },
    stated: { rows: "Total items", sums: { price: "Total", qty: "Total" } },
  });
  // Right count, right totals: said as agreeing. The row with words for a price is counted as having no figure only when the total is off.
  const good = readByMap(PARTS, m, one(sheet("3", "3.75")), "p.csv");
  assert.deepEqual([good.rows.length, good.statedRows], [3, 3]);
  assert.ok(good.notes.some((n) => n === 'the file\'s total of price ("Total": 3.75) agrees with the 3 rows read'));
  assert.ok(good.notes.some((n) => n.startsWith('the file\'s total of qty ("Total": 16) agrees')));
  // The total lines themselves were passed over and named, not read as rows.
  assert.equal(good.notes.filter((n) => n.includes("is not a row")).length, 2);
  // A total that does not agree: said loudly, with the two figures and how many rows gave none. No row is changed.
  const off = readByMap(PARTS, m, one(sheet("4", "9.75")), "p.csv");
  assert.equal(off.statedRows, 4);
  assert.ok(
    off.notes.some(
      (n) =>
        n ===
        'THE TOTAL DOES NOT AGREE: the file states 9.75 for price ("Total") and the rows read add up to 3.75; 1 row has no figure for it. No row was changed',
    ),
    off.notes.join("\n"),
  );
  assert.deepEqual(
    (off.rows as Array<Record<string, { value: unknown }>>).map((r) => r.price.value),
    [1.5, 2.25, null],
  );
  // A label the file does not have, and one with no figure: the check is said not to have been made.
  const none = readByMap(
    PARTS,
    map({
      columns: { sku: "code", price: "cost" },
      stated: { rows: "Count of lines", sums: { price: "Total items" } },
    }),
    one("code,cost\nA-1,1\nTotal items: none,\n"),
    "p.csv",
  );
  assert.deepEqual(none.notes.filter((n) => n.includes("was not checked")).length, 2);
  assert.throws(() => map({ columns: { sku: "code" }, stated: { sums: { nope: "Total" } } }), /names "nope"/);
  // Through a whole read: the count the file states that differs from the rows read becomes the read's own flag.
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "p.csv", bytes: Buffer.from(sheet("4", "9.75")) },
    schema: PARTS,
    map: m,
  });
  assert.ok(r.flags.includes("the document states 4 rows and 3 were read"), r.flags.join("\n"));
  // The example stock sheet states "Total items: 8", and eight are read: no such flag.
  const stock = await reader.read({
    file: join(FILES, "2-stock-export-quorrin.xlsx"),
    schema: loadSchema("price_list"),
    map: JSON.parse(readFileSync(join(ROOT, "examples", "maps", "2-stock-export-quorrin.map.json"), "utf8")),
  });
  assert.deepEqual([stock.rows.length, stock.flags.filter((f) => f.includes("the document states")).length], [8, 0]);
  assert.equal(reader.runs()[0].stated_rows, 8);
  reader.close();
});

test("task 065: a heading that says figures are in thousands is carried as the basis of each figure; the figure stays as printed", async () => {
  const { extractionPrompt } = await import("../src/prompt");
  // To a model: said in the instruction.
  assert.match(
    extractionPrompt({ schema: PARTS, fileName: "f.pdf", sandboxName: "f.pdf", textName: "t", pages: 1, cached: null }),
    /A HEADING OR A NOTE THAT CHANGES HOW EVERY FIGURE IS READ[\s\S]*Never multiply, divide or convert a figure because of such a note/,
  );
  // By a column map: the user gives the basis for the column; the trap's sheet says pack sizes are in thousands and prices per thousand.
  const c = loadGolden(join(ROOT, "eval", "golden")).find((x) => x.id === "trap-12")!;
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const m = {
    schema: "price_list",
    columns: {
      sku: "SKU",
      description: "Description",
      pack_size: { heading: "Pack", basis: "thousands of pieces" },
      unit_price: { heading: "Price each (USD)", unit: "usd_per_each", basis: "per thousand" },
    },
  };
  const r = await reader.read({ file: c.file, schema: c.schema, map: m });
  assert.deepEqual(
    r.rows.map((x) => [
      x.cells.pack_size.value,
      x.cells.pack_size.basis,
      x.cells.unit_price.value,
      x.cells.unit_price.raw,
      x.cells.unit_price.basis,
    ]),
    [
      [5, "thousands of pieces", 12.5, "$12.50", "per thousand"],
      [5, "thousands of pieces", 9.75, "$9.75", "per thousand"],
    ],
  );
  const row = reader.rows(c.schema)[0];
  assert.deepEqual(
    [row.pack_size, row.pack_size__basis, row.unit_price, row.unit_price__basis],
    [5, "thousands of pieces", 12.5, "per thousand"],
  );
  reader.close();
});

test("nothing is assumed or cut quietly: a unit taken from the field is said, and a long basis, unit or source is kept whole", async () => {
  const { storedRow } = await import("../src/handback");
  // The map ties "Kilos" to weight and names no unit: the field's own unit is taken, and the read says so.
  const got = readByMap(
    PARTS,
    map({ columns: { sku: "code", weight: "kilos", price: { heading: "cost", unit: "usd_per_each" } } }),
    one("code,kilos,cost\nA-1,2,1.50"),
    "p.csv",
  );
  assert.deepEqual(got.notes, ['the map names no unit for "kilos"; its figures are taken as kg, the unit of weight']);
  // A basis, a unit and a source's name as long as the file made them: stored whole.
  const long =
    "net of the trade discount agreed in the framework contract of the spring, and of carriage, per the note on page 9";
  const row = storedRow(
    PARTS,
    {
      page: 1,
      sku: "A-1",
      qty: { value: 4, unit: "boxes of twelve as packed for the northern depot only", basis: long, raw: "4" },
      source: { value: long },
    },
    "t",
    [],
  );
  assert.deepEqual(
    [row.cells.qty.basis, row.cells.qty.unit, row.statedSource],
    [long, "boxes of twelve as packed for the northern depot only", long],
  );
});

test("task 046: a large CSV is read in a small, fixed heap, its rows never all held; every row is stored", async () => {
  // 60,000 rows in 80 MB of heap, in a process of its own; then what it stored is looked at from here.
  const dataDir = tmp();
  const out = execFileSync(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--max-old-space-size=80",
      "--import",
      "tsx",
      join(ROOT, "eval", "make", "large.mts"),
      "60000",
      dataDir,
    ],
    { cwd: ROOT, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
  );
  const got = JSON.parse(out) as { status: string; stored: number; want: number };
  assert.deepEqual([got.status, got.stored], ["saved", 60_000]);
  const reader = await openReader({ dataDir, model: standInModel() });
  const one = (sql: string) => Number((reader.store.db.prepare(sql).get() as { n: number }).n);
  assert.equal(one("SELECT COUNT(*) AS n FROM readings"), 60_001);
  assert.equal(one("SELECT COUNT(*) AS n FROM readings WHERE dup = 1"), 1);
  assert.equal(Math.round(one("SELECT SUM(price) AS n FROM rows_large") * 100), got.want);
  reader.close();
});

test("task 046: a read of more than 10,000 rows still gives every row in its result, in the file's order", async () => {
  const schema = loadSchema("price_list");
  const rows = Array.from({ length: 10_050 }, (_, i) => `K-${i},1.25`);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "many.csv", bytes: Buffer.from(`code,cost\n${rows.join("\n")}\n`) },
    schema,
    map: { schema: "price_list", columns: { sku: "code", unit_price: { heading: "cost", unit: "usd_per_each" } } },
  });
  assert.equal(r.status, "saved");
  assert.equal(r.rows.length, 10_050);
  assert.deepEqual([r.rows[0].cells.sku.value, r.rows[10_049].cells.sku.value], ["K-0", "K-10049"]);
  reader.close();
});

test("a long run of blank rows does not move the rows after it: each value names the cell it was printed in", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Stock");
  sheet.getRow(1).values = ["code", "cost"];
  sheet.getRow(2).values = ["A-1", 1];
  sheet.getRow(8000).values = ["A-2", 2];
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "gap.xlsx", bytes: Buffer.from(await book.xlsx.writeBuffer()) },
    schema: loadSchema("price_list"),
    map: { schema: "price_list", columns: { sku: "code", unit_price: { heading: "cost", unit: "usd_per_each" } } },
  });
  assert.deepEqual(
    r.rows.map((x) => x.cells.sku.cell),
    ["A2", "A8000"],
  );
  reader.close();
});

test("task 046: a cell that opens a quote and never closes it costs one pass over the file, not one per line", () => {
  const lines = Array.from({ length: 60_000 }, (_, i) => `P-${i},part ${i},1.25`);
  const t0 = Date.now();
  const got = csvLines(`code,what,cost\nX-1,"never closed,2\n${lines.join("\n")}`);
  assert.deepEqual([got.length, got[1].line], [2, 2]);
  assert.ok(got[1].text.endsWith("P-59999,part 59999,1.25"));
  // Going back over the held text at each line took minutes at this size.
  assert.ok(Date.now() - t0 < 5000);
});
