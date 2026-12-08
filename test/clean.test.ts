import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { cleanTable } from "../src/clean";
import { tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const MESSY = [
  ["Made-up stock list, November", "", "", "", ""],
  ["", "", "", "", ""],
  ["  Item code ", "Price", "Count", "Received", "Note"],
  ["A-1", "$1,204.50", "12", "2026-11-03", "  ok   "],
  ["A-2", "$0.90", "-", "3 Nov 2026", "Call for quote"],
  ["", "", "", "", ""],
  ["Item code", "Price", "Count", "Received", "Note"],
  ["A-3", "$15", "1,000", "Nov 4, 2026", "n/a"],
];

test("task 13: a messy table becomes typed columns, and every change is on the report with row, column, before, after and why", () => {
  const c = cleanTable(MESSY);
  assert.equal(c.headingRow, 3);
  assert.deepEqual(
    c.columns.map((x) => [x.name, x.type, x.unit]),
    [
      ["Item code", "text", null],
      ["Price", "number", "$"],
      ["Count", "number", null],
      ["Received", "date", null],
      ["Note", "text", null],
    ],
  );
  assert.deepEqual(
    c.rows.map((r) => [r.source, ...r.values]),
    [
      [4, "A-1", 1204.5, 12, "2026-11-03", "ok"],
      [5, "A-2", 0.9, null, "2026-11-03", "Call for quote"],
      [8, "A-3", 15, 1000, "2026-11-04", "n/a"],
    ],
  );
  const said = (row: number, column: string) => c.changes.find((x) => x.row === row && x.column === column);
  assert.deepEqual(said(4, "Price"), {
    row: 4,
    column: "Price",
    before: "$1,204.50",
    after: "1204.5",
    why: 'a figure; the sign "$" moved to the column\'s unit',
  });
  assert.deepEqual(said(5, "Count"), {
    row: 5,
    column: "Count",
    before: "-",
    after: "",
    why: "a mark with no letter or digit, taken as empty",
  });
  assert.deepEqual(said(5, "Received"), {
    row: 5,
    column: "Received",
    before: "3 Nov 2026",
    after: "2026-11-03",
    why: "a date, written YYYY-MM-DD",
  });
  assert.equal(said(4, "Note")?.why, "spaces trimmed");
  assert.equal(said(3, "Item code")?.before, "  Item code ");
  // Words are never interpreted, and nothing outside the table is lost without a word.
  assert.equal(c.changes.filter((x) => /quote|n\/a/.test(x.before)).length, 0);
  assert.deepEqual(c.notes, [
    'row 1 is above the headings (a title or a note) and is left out: "Made-up stock list, November"',
    "row 6 is empty and is left out",
    "row 7 repeats the headings and is left out",
  ]);
});

test("task 13: a column it cannot settle is left as written and said: a word among figures, slash dates of unknown order", () => {
  const c = cleanTable([
    ["code", "price", "day", "seen"],
    ["A", "1.50", "03/04/2026", "13/04/2026"],
    ["B", "TBD", "05/06/2026", "02/05/2026"],
    ["C", "2.00", "07/08/2026", "01/12/2026"],
  ]);
  assert.deepEqual(
    c.columns.map((x) => [x.name, x.type, x.blockers]),
    [
      ["code", "text", []],
      ["price", "text", [3]],
      ["day", "text", []],
      ["seen", "date", []],
    ],
  );
  assert.deepEqual(
    c.rows.map((r) => r.values[1]),
    ["1.50", "TBD", "2.00"],
  );
  assert.deepEqual(
    c.rows.map((r) => r.values[2]),
    ["03/04/2026", "05/06/2026", "07/08/2026"],
  );
  // The day first in one row (13/04) settles the whole column: 02/05 is 2 May.
  assert.deepEqual(
    c.rows.map((r) => r.values[3]),
    ["2026-04-13", "2026-05-02", "2026-12-01"],
  );
  assert.match(c.notes.join("\n"), /column "price" is mostly figures, kept as text because of rows 3/);
  assert.match(
    c.notes.join("\n"),
    /column "day": dates written with slashes never show whether the day or the month comes first; left as written/,
  );
  // An impossible date is not a date: the column stays as written.
  assert.equal(
    cleanTable([
      ["d", "x"],
      ["2026-02-30", "1"],
      ["2026-03-01", "2"],
    ]).columns[0].type,
    "text",
  );
});

test("task 13: reader clean writes the clean CSV and the report of changes, and reads a workbook's sheet", () => {
  const dir = tmp();
  const csv = join(dir, "messy.csv");
  writeFileSync(
    csv,
    MESSY.map((r) => r.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n"),
  );
  const run = (file: string) =>
    spawnSync(process.execPath, [join(ROOT, "bin", "reader.mjs"), "clean", file, "--out", dir], {
      encoding: "utf8",
      env: { ...process.env, ANTHROPIC_API_KEY: "" },
    });
  const r = run(csv);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^3 rows, 5 columns \(headings on row 3\); \d+ cells changed\./);
  assert.equal(
    readFileSync(join(dir, "messy.clean.csv"), "utf8").split("\n")[0],
    "Item code,Price ($),Count,Received,Note",
  );
  assert.match(readFileSync(join(dir, "messy.changes.csv"), "utf8"), /^row,column,before,after,why\n/);
  const w = run(join(ROOT, "examples", "files", "2-stock-export-quorrin.xlsx"));
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /^15 rows, 8 columns \(headings on row 4, sheet "Stock"\)/);
  assert.match(w.stdout, /Net \$: text/);
  assert.match(w.stdout, /column "Net \$" is mostly figures, kept as text because of rows 9/);
  assert.match(w.stdout, /row 5 has one cell filled \("FASTENERS"\): perhaps a section name or a note; kept as a row/);
});

test("task 13: a sheet of 200,000 rows is cleaned without overflowing the call stack (found on a public 117,178-row CSV)", () => {
  const rows = [["Id", "Amount"], ...Array.from({ length: 200_000 }, (_, i) => [String(i), `$${i}.50`])];
  const c = cleanTable(rows);
  assert.equal(c.rows.length, 200_000);
  assert.equal(c.columns[1].type, "number");
  assert.equal(c.columns[1].unit, "$");
});
