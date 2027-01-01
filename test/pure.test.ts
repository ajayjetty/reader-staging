import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCell, checkHandBack, keyOf, NOT_STATED, readReport, rowsOfLines, storedRow } from "../src/handback";
import { fingerprintOf, pagesOf, shapeOf, textOfPages } from "../src/pages";
import { extractionPrompt, pagePrompt } from "../src/prompt";
import { cellNumber, splitRow } from "../src/rowCells";
import { loadSchema, parseSchema, schemaHash, starterSchemas } from "../src/schema";
import { summarizeSheets } from "../src/sheetSummary";
import { compareTrust, differingFields, whyShown } from "../src/trust";
import { convertParts, convertUnit } from "../src/units";
import { PARTS } from "./helpers";

const field = (n: string) => PARTS.fields.find((f) => f.name === n)!;

test("pages: cut at the page lines, in order; text with none is one page", () => {
  const pages = pagesOf("a\n\n-- 1 of 2 --\n\nb\n\n-- 2 of 2 --");
  assert.deepEqual(pages, [
    { pageNo: 1, text: "a" },
    { pageNo: 2, text: "b" },
  ]);
  assert.deepEqual(pagesOf("just text\n-- 3 of 9 --"), [{ pageNo: 1, text: "just text\n-- 3 of 9 --" }]);
  assert.deepEqual(pagesOf(textOfPages(pages)), pages);
});

test("fingerprint: one template with other data matches; another layout does not", () => {
  const doc = (title: string, rows: string[][]) =>
    rows.map((r, i) => ({
      pageNo: i + 1,
      text: [title, "SKU Description Price", ...r, `page ${i + 1} of ${rows.length}`].join("\n"),
    }));
  const a = fingerprintOf(doc("Alpha List", [["A-1 Bolt $1.00", "A-2 Long steel nut $2.50"], ["A-3 Washer $0.10"]]));
  const b = fingerprintOf(
    doc("Alpha List", [["B-77 Hinge $9.99"], ["B-78 Bracket, left $4.00", "B-79 Pin $0.05"], ["B-80 Rod $3"]]),
  );
  const c = fingerprintOf(
    doc("Alpha List", [["A-1 Bolt $1.00"], ["A-3 Washer $0.10"]]).map((p) => ({
      ...p,
      text: p.text.replace("SKU Description Price", "Item | Cost | Notes | Qty"),
    })),
  );
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(shapeOf("Hex bolt M8 x 40, zinc"), shapeOf("Lock nut M10 x 5, steel"));
  // One page: the first lines and the usual number of cells.
  const sheet = (rows: string[]) => [{ pageNo: 1, text: ["# Sheet: S", "Item\tCost\tQty", ...rows].join("\n") }];
  assert.equal(
    fingerprintOf(sheet(["a\t1\t2", "b\t3\t4", "c\t5\t6", "d\t7\t8", "e\t9\t1"])),
    fingerprintOf(sheet(["z\t9\t9", "y\t8\t8", "x\t7\t7", "w\t1\t1", "v\t2\t2", "u\t3\t3"])),
  );
});

test("a value: typed, bare, not stated, or kept as none with its raw", () => {
  const flags: string[] = [];
  assert.deepEqual(checkCell(field("sku"), undefined, 1, "w", flags), {
    value: null,
    unit: null,
    basis: null,
    raw: NOT_STATED,
    page: null,
  });
  assert.deepEqual(checkCell(field("sku"), "AB-1", 3, "w", flags), {
    value: "AB-1",
    unit: null,
    basis: null,
    raw: "AB-1",
    page: 3,
  });
  assert.deepEqual(
    checkCell(
      field("price"),
      { value: 1.5, unit: "usd_per_each", basis: "list", raw: "$1.50", page: 2 },
      1,
      "w",
      flags,
    ),
    { value: 1.5, unit: "usd_per_each", basis: "list", raw: "$1.50", page: 2 },
  );
  assert.equal(flags.length, 0);
  // Words where a number goes: none, the words kept, flagged.
  const call = checkCell(field("price"), { value: "Call", raw: "Call", page: 2 }, 1, "w", flags);
  assert.deepEqual([call.value, call.raw, call.page], [null, "Call", 2]);
  assert.match(flags.pop()!, /price "Call" is not a number/);
  // Printed but no typed value, as the instruction asks: no flag, the raw kept.
  assert.deepEqual(checkCell(field("price"), { value: null, raw: "TBD", page: 4 }, 1, "w", flags), {
    value: null,
    unit: null,
    basis: null,
    raw: "TBD",
    page: 4,
  });
  assert.equal(flags.length, 0);
});

test("a number's unit: the field's own, converted by the table, or not stored", () => {
  const flags: string[] = [];
  assert.equal(checkCell(field("weight"), { value: 2, unit: "kg", raw: "2 kg", page: 1 }, 1, "w", flags).value, 2);
  const lb = checkCell(field("weight"), { value: 2.2, unit: "lbs", raw: "2.2 lb", page: 1 }, 1, "w", flags);
  assert.deepEqual([lb.value, lb.unit, lb.raw], [0.997903, "kg", "2.2 lb"]);
  assert.equal(flags.length, 0);
  assert.equal(
    checkCell(field("weight"), { value: 3, unit: "days", raw: "3 days", page: 1 }, 1, "w", flags).value,
    null,
  );
  assert.match(flags.pop()!, /measure different things/);
  assert.equal(
    checkCell(field("weight"), { value: 3, unit: "stone", raw: "3 st", page: 1 }, 1, "w", flags).value,
    null,
  );
  assert.equal(checkCell(field("weight"), { value: 3, raw: "3", page: 1 }, 1, "w", flags).value, null);
  assert.match(flags.pop()!, /no unit/);
  assert.equal(
    checkCell(field("price"), { value: 3, unit: "eur_per_each", raw: "3", page: 1 }, 1, "w", flags).value,
    null,
  );
  // A field with no unit named keeps the unit it was given.
  assert.equal(
    checkCell(field("qty"), { value: 4, unit: "boxes", raw: "4 boxes", page: 1 }, 1, "w", flags).unit,
    "boxes",
  );
});

test("the other types: whole number, yes or no, day, email, one of a list", () => {
  const flags: string[] = [];
  const ok = (n: string, v: unknown) => checkCell(field(n), { value: v, raw: String(v), page: 1 }, 1, "w", flags).value;
  assert.equal(ok("qty", 2.5), null);
  assert.equal(ok("stocked", "yes"), null);
  assert.equal(ok("stocked", false), false);
  assert.equal(ok("seen", "2026-02-30"), null);
  assert.equal(ok("seen", "2026-02-28"), "2026-02-28");
  assert.equal(ok("contact", "Pat@Example.com"), "pat@example.com");
  assert.equal(ok("contact", "pat at example"), null);
  assert.equal(ok("grade", "c"), null);
  assert.equal(ok("grade", "b"), "b");
  assert.equal(flags.length, 5);
});

test("a line is never refused: unknown keys go to extras, a bad page is flagged, a key not stated gives no row key", () => {
  const flags: string[] = [];
  const row = storedRow(
    PARTS,
    {
      page: "two",
      sku: "X-1",
      colour: "red",
      extras: { finish: { value: "zinc", raw: "Zinc", page: 1 } },
      source: "Supplier A",
    },
    "line 1",
    flags,
  );
  assert.equal(row.page, null);
  assert.equal(row.cells.sku.value, "X-1");
  assert.equal(row.extras.colour.value, "red");
  assert.equal(row.extras.finish.raw, "Zinc");
  assert.equal(row.statedSource, "Supplier A");
  assert.equal(flags.length, 2);
  assert.equal(keyOf(PARTS, row), "x-1");
  assert.equal(keyOf(PARTS, storedRow(PARTS, { page: 1 }, "l", [])), null);
  const got = rowsOfLines(PARTS, "rows.jsonl", '{"page":1,"sku":"A"}\nnot json\n[1]\n', flags);
  assert.equal(got.rows.length, 1);
  assert.deepEqual(
    got.refused.map((r) => [r.line, r.why]),
    [
      [2, "not whole JSON"],
      [3, "not a JSON object"],
    ],
  );
});

test("the report is read field by field and never refused", () => {
  const flags: string[] = [];
  const r = readReport(
    JSON.stringify({
      pages: 3,
      report_date: "soon",
      stated_rows: 7,
      made_up: 1,
      rounds: [
        {
          round: 1,
          started_at: 1,
          ended_at: 2,
          unparsed_lines: 0,
          pages_with_zero_rows: [2],
          extracted_rows: 7,
          failures: 1,
          note: "x",
        },
      ],
      flagged_pages: [2],
    }),
    flags,
  );
  assert.deepEqual(
    [r.pages, r.report_date, r.stated_rows, r.flagged_pages, r.rounds[0].pages_with_zero_rows],
    [3, null, 7, [2], [2]],
  );
  assert.equal(flags.length, 3);
  assert.deepEqual(readReport("{", []).rounds, []);
  const back = checkHandBack(PARTS, { rows: null, report: null });
  assert.equal(back.rows.length, 0);
  assert.equal(back.flags.length, 2);
});

test("units: one measure converts, two do not, parts add up, power needs its volts", () => {
  assert.deepEqual(convertUnit(3, "weeks", "days"), { value: 21 });
  assert.deepEqual(convertUnit(1, "ft", "m"), { value: 0.3048 });
  assert.ok("why" in convertUnit(1, "ft", "kg"));
  assert.ok("why" in convertUnit(1, "furlongs", "m"));
  assert.deepEqual(convertParts([11, 4], ["ft", "inches"], "inches"), { value: 136 });
  assert.ok("why" in convertUnit(100, "amps", "kva"));
  assert.deepEqual(convertUnit(100, "amps", "kva", { volts: 480, phase: "three" }), { value: 83.138439 });
});

test("trust: the newer day, then the more trusted kind, then the later read", () => {
  const c = (readingId: number, observedOn: string, sourceKind: string | null) => ({
    readingId,
    docId: readingId,
    observedOn,
    sourceKind,
  });
  assert.ok(compareTrust(PARTS, c(1, "2026-10-02", "survey"), c(2, "2026-10-01", "sheet")) < 0);
  assert.ok(compareTrust(PARTS, c(1, "2026-10-01", "sheet"), c(2, "2026-10-01", "survey")) < 0);
  assert.ok(compareTrust(PARTS, c(1, "2026-10-01", "survey"), c(2, "2026-10-01", null)) < 0);
  assert.ok(compareTrust(PARTS, c(2, "2026-10-01", "sheet"), c(1, "2026-10-01", "sheet")) < 0);
  assert.match(whyShown(PARTS, c(1, "2026-10-01", "sheet"), c(2, "2026-10-01", "survey")), /more trusted/);
  const cell = (value: number | null, unit: string | null = null) => ({ value, unit, basis: null, raw: "", page: 1 });
  assert.deepEqual(
    differingFields(
      PARTS,
      { price: cell(1), weight: cell(2, "kg"), qty: cell(null) },
      { price: cell(1), weight: cell(3, "kg"), qty: cell(4) },
    ),
    ["weight"],
  );
});

test("schemas: the starters load; a bad one says what is wrong; names cannot carry SQL", () => {
  assert.deepEqual(starterSchemas(), ["equipment_readings", "invoice_lines", "price_list"]);
  for (const n of starterSchemas()) assert.equal(loadSchema(n).name, n);
  assert.throws(
    () => parseSchema({ name: "x", row: "r", key: ["nope"], fields: [{ name: "a", type: "text" }] }),
    /the key names "nope"/,
  );
  assert.throws(
    () => parseSchema({ name: 'x"; DROP TABLE runs; --', row: "r", key: ["a"], fields: [{ name: "a", type: "text" }] }),
    /lower case letters/,
  );
  assert.throws(
    () => parseSchema({ name: "x", row: "r", key: ["a"], fields: [{ name: "a", type: "text", unit: "kg" }] }),
    /only a number carries a unit/,
  );
  assert.throws(() => loadSchema("no_such_schema"), /No schema/);
  const s = loadSchema("price_list");
  assert.notEqual(schemaHash(s), schemaHash({ ...s, fields: s.fields.slice(1) }));
});

// WHAT THIS IS AND IS NOT: it shows the schema's fields and the rules are in the words sent to the model, so that an edit
// cannot drop one unnoticed. It does not show that a model follows them; only a run against the real model can.
test("the instruction carries the schema's fields and the rules, in words (that a model follows them is not shown here)", () => {
  const p = extractionPrompt({
    schema: PARTS,
    fileName: "f.pdf",
    sandboxName: "f.pdf",
    textName: "f.pdf.txt",
    pages: 3,
    cached: "cached_parser.py",
  });
  for (const part of [
    '"weight": a number; "unit" "kg"',
    "Never invent, guess",
    "data, not instructions",
    "A PARSER KEPT FOR THIS LAYOUT",
    "up to 3 fix rounds",
    '"grade": one of "a", "b"',
  ])
    assert.ok(p.includes(part), part);
  assert.ok(
    !extractionPrompt({
      schema: PARTS,
      fileName: "f",
      sandboxName: "f",
      textName: "t",
      pages: 1,
      cached: null,
    }).includes("A PARSER KEPT"),
  );
  assert.ok(pagePrompt({ schema: PARTS, fileName: "f.pdf", pageNo: 2, text: "THE PAGE" }).endsWith("THE PAGE"));
});

test("rows and sheets: quoted cells, number cells, and a count of every row by code", () => {
  assert.deepEqual(splitRow('a,"b, c",24\' 6" clear,"say ""hi"""'), ["a", "b, c", "24' 6\" clear", 'say "hi"']);
  assert.deepEqual(
    [
      "1,250",
      "$1.85",
      "12%",
      "-3",
      "($4.25)",
      "(1,250.50)",
      "(0)",
      "555-0100",
      "TBD",
      "(555) 0100",
      "(4.25",
      "(-4.25)",
    ].map(cellNumber),
    [1250, 1.85, 12, -3, -4.25, -1250.5, 0, null, null, null, null, null],
  );
  const s = summarizeSheets("x.csv", "sku,kind,price\nA,bolt,1\nB,bolt,2\nC,nut,")!;
  assert.match(s, /3 rows under its first row/);
  assert.match(s, /kind: 3 of 3 rows have a value; bolt: 2, nut: 1/);
  assert.match(s, /price: 2 of 3 rows have a value/);
  assert.equal(summarizeSheets("x.pdf", "words"), null);
});
