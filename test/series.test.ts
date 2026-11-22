import assert from "node:assert/strict";
import { test } from "node:test";
import { openReader, standInModel, type Reader } from "../src/index";
import { PARTS, tmp } from "./helpers";

const MAP = {
  schema: "parts",
  columns: { sku: "code", price: "cost", weight: "kilos", stocked: { heading: "stocked", yes: ["Yes"], no: ["No"] } },
};
const read = (reader: Reader, name: string, day: string, rows: string, kind: string | null = null) =>
  reader.read({
    file: { name, bytes: Buffer.from(`code,cost,kilos,stocked\n${rows}`) },
    schema: PARTS,
    sourceKind: kind,
    map: { ...MAP, reportDate: day },
  });

test("task 086: the series is one row per key per date, as the files stated it; nothing is carried from one date to the next", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "jan.csv", "2026-01-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\n");
  await read(reader, "feb.csv", "2026-02-01", "A-1,1.10,,Yes\n");
  await read(reader, "mar.csv", "2026-03-01", "A-1,ask,2,No\nA-2,5.50,1,No\nA-3,9.00,3,Yes\n");
  const s = reader.series(PARTS);
  assert.deepEqual(
    s.map((r) => [r.key, r.date, r.cells.price.value, r.cells.weight.value, r.file]),
    [
      ["a-1", "2026-01-01", 1, 2, "jan.csv"],
      ["a-1", "2026-02-01", 1.1, null, "feb.csv"],
      ["a-1", "2026-03-01", null, 2, "mar.csv"],
      ["a-2", "2026-01-01", 5, 1, "jan.csv"],
      ["a-2", "2026-03-01", 5.5, 1, "mar.csv"],
      ["a-3", "2026-03-01", 9, 3, "mar.csv"],
    ],
  );
  // February's file gave no weight: the series says not stated for February, where the table of rows that show takes January's.
  assert.deepEqual([s[1].cells.weight.raw, reader.rows(PARTS).find((r) => r.sku === "A-1")!.weight], ["Not stated", 2]);
  // Words where a price goes are kept as words, in their month.
  assert.deepEqual([s[2].cells.price.value, s[2].cells.price.raw], [null, "ask"]);
  // A person's correction is not in the series: it says what is true now, not what March's file said.
  reader.correct(PARTS, "A-1", "price", { value: 1.25, unit: "usd_per_each" });
  assert.deepEqual(
    [reader.rows(PARTS).find((r) => r.sku === "A-1")!.price, reader.series(PARTS)[2].cells.price.value],
    [1.25, null],
  );
  reader.close();
});

test("task 087: two readings of one key on one date are one row by the trust order, field by field, or every reading when asked", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "survey.csv", "2026-01-01", "A-1,1.20,2,Yes\n", "survey");
  await read(reader, "sheet.csv", "2026-01-01", "A-1,1.00,,Yes\n", "sheet");
  const one = reader.series(PARTS);
  // The sheet is the more trusted kind: its price. It states no weight: the survey's. Each field says which file.
  assert.deepEqual(
    one.map((r) => [
      r.readings,
      r.file,
      r.cells.price.value,
      r.cells.price.file,
      r.cells.weight.value,
      r.cells.weight.file,
    ]),
    [[2, "sheet.csv", 1, "sheet.csv", 2, "survey.csv"]],
  );
  assert.deepEqual(
    reader.series(PARTS, { sameDay: "all" }).map((r) => [r.file, r.cells.price.value, r.readings]),
    [
      ["sheet.csv", 1, 1],
      ["survey.csv", 1.2, 1],
    ],
  );
  reader.close();
});

test("task 090: the series as CSV, wide (a column per field, a number with its unit) and long (a line per field)", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "jan.csv", "2026-01-01", "A-1,1.00,2,Yes\n");
  await read(reader, "feb.csv", "2026-02-01", '"=A-9",2.00,,No\n');
  const wide = reader.seriesCsv(PARTS, "wide").trim().split("\n");
  assert.equal(
    wide[0],
    "sku,_date,price,price__unit,weight,weight__unit,qty,qty__unit,stocked,seen,contact,grade,_file,_readings",
  );
  assert.deepEqual(wide.slice(1), [
    "'=A-9,2026-02-01,2,usd_per_each,,,,,false,,,,feb.csv,1",
    "A-1,2026-01-01,1,usd_per_each,2,kg,,,true,,,,jan.csv,1",
  ]);
  const long = reader.seriesCsv(PARTS, "long").trim().split("\n");
  assert.equal(long[0], "sku,_date,field,value,unit,raw,file");
  assert.equal(long.length, 1 + 2 * 7);
  assert.ok(
    long.includes("A-1,2026-01-01,price,1,usd_per_each,1.00,jan.csv") &&
      long.includes("A-1,2026-01-01,qty,,,Not stated,"),
  );
  reader.close();
});

test("tasks 093 and 098: holes in the series are reported and never filled; what changed between two dates is said", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  assert.throws(() => reader.diff(PARTS), /Two dates are needed to compare, and nothing has been read/);
  await read(reader, "jan.csv", "2026-01-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\nA-4,7.00,1,Yes\n");
  assert.throws(() => reader.diff(PARTS), /only 2026-01-01 has been read/);
  await read(reader, "feb.csv", "2026-02-01", "A-1,1.10,2,Yes\nA-4,7.00,1,Yes\n");
  await read(reader, "mar.csv", "2026-03-01", "A-1,1.10,2.5,No\nA-2,ask,1,No\nA-3,9.00,3,Yes\n");
  const g = reader.gaps(PARTS);
  assert.deepEqual(g.dates, ["2026-01-01", "2026-02-01", "2026-03-01"]);
  // A-2 is on January's and March's lists and not on February's. A-4 was listed and is not on the latest. A-3 is new.
  assert.deepEqual(
    [g.missing, g.notInLatest, g.newInLatest],
    [[{ key: "a-2", first: "2026-01-01", last: "2026-03-01", absent: ["2026-02-01"] }], ["a-4"], ["a-3"]],
  );
  // The hole is still a hole: no February row for A-2 anywhere.
  assert.equal(reader.series(PARTS).filter((r) => r.key === "a-2").length, 2);
  // The last two dates, when none are named.
  const d = reader.diff(PARTS);
  assert.deepEqual(
    [d.from, d.to, d.appeared, d.gone, d.unchanged],
    ["2026-02-01", "2026-03-01", ["a-2", "a-3"], ["a-4"], 0],
  );
  assert.deepEqual(d.changed, [
    { key: "a-1", field: "weight", from: 2, to: 2.5, unit: "kg", by: 0.5, share: 0.25 },
    { key: "a-1", field: "stocked", from: true, to: false, unit: null },
  ]);
  // Two named dates. A price that became words is a change to "not stated", not a change of figure.
  const y = reader.diff(PARTS, "2026-01-01", "2026-03-01");
  assert.deepEqual(
    y.changed.find((c) => c.key === "a-2"),
    { key: "a-2", field: "price", from: 5, to: null, unit: "usd_per_each" },
  );
  assert.deepEqual(
    y.changed.find((c) => c.key === "a-1" && c.field === "price"),
    { key: "a-1", field: "price", from: 1, to: 1.1, unit: "usd_per_each", by: 0.1, share: 0.1 },
  );
  assert.throws(
    () => reader.diff(PARTS, "2026-01-01", "2026-06-01"),
    /No file of 2026-06-01 has been read for parts\. The dates on file: 2026-01-01, 2026-02-01, 2026-03-01\./,
  );
  reader.close();
});

test("tasks 091, 092 and 101: a made-up year of monthly lists, with a layout change, a missing month, an item added and one dropped, read end to end", async () => {
  const { run } = await import("../docs/examples/a-year-of-reports/run.mts");
  const { year } = await import("../docs/examples/a-year-of-reports/make");
  const { reads, series, gaps, overYear, wide } = await run(null);
  assert.equal(reads.length, 11);
  assert.ok(
    reads.every((r) => r.status === "saved" && r.usage.calls === 0),
    reads
      .filter((r) => r.status !== "saved")
      .map((r) => r.message)
      .join("\n"),
  );
  // THE KEY: every row the supplier listed, in every month a file arrived for, is in the series with its price and lead time.
  const listed = year()
    .filter((m) => m.file)
    .flatMap((m) => m.rows.map((r) => ({ date: m.date, ...r })));
  assert.equal(series.length, listed.length);
  assert.equal(series.length, 69);
  for (const want of listed) {
    const got = series.find((r) => r.key === want.sku.toLowerCase() && r.date === want.date);
    assert.ok(got, `${want.sku} ${want.date} is not in the series`);
    assert.deepEqual(
      [got.cells.unit_price.value, got.cells.lead_time.value, got.cells.lead_time.unit, got.cells.pack_size.value],
      [want.price === "POA" ? null : want.price, want.days, "days", want.pack],
      `${want.sku} ${want.date}`,
    );
  }
  // July never arrived: there is no July row for anything. The June hole for one item is reported. The dropped item is named.
  assert.deepEqual(
    [gaps.dates.length, gaps.dates.includes("2026-07-01"), series.some((r) => r.date === "2026-07-01")],
    [11, false, false],
  );
  assert.deepEqual(
    [gaps.missing, gaps.notInLatest],
    [[{ key: "yr-03", first: "2026-01-01", last: "2026-12-01", absent: ["2026-06-01"] }], ["yr-05"]],
  );
  // "POA" in March is March's own reading, kept as words.
  const march = series.find((r) => r.key === "yr-04" && r.date === "2026-03-01")!;
  assert.deepEqual([march.cells.unit_price.value, march.cells.unit_price.raw], [null, "POA"]);
  // The October layout (other headings, weeks for days, a workbook) lands in the same columns.
  const oct = series.find((r) => r.key === "yr-04" && r.date === "2026-10-01")!;
  assert.deepEqual(
    [oct.cells.lead_time.value, oct.cells.lead_time.raw, oct.file],
    [14, "2 weeks", "prices-2026-10.xlsx"],
  );
  assert.deepEqual([overYear.appeared, overYear.gone], [["yr-07"], ["yr-05"]]);
  assert.deepEqual(
    overYear.changed.find((c) => c.key === "yr-06"),
    { key: "yr-06", field: "unit_price", from: 64, to: 76.07, unit: "usd_per_each", by: 12.07, share: 0.1886 },
  );
  assert.equal(wide.trim().split("\n").length, 70);
});

test("task 100: say how often a file is expected, and a date with no file is reported", async () => {
  const { expectedDates } = await import("../src/series");
  assert.deepEqual(expectedDates("2026-01-01", "2026-04-01", "month"), [
    "2026-01-01",
    "2026-02-01",
    "2026-03-01",
    "2026-04-01",
  ]);
  // A month too short for the day gives its last day, and the next month goes back to the day.
  assert.deepEqual(expectedDates("2026-01-31", "2026-04-30", "month"), [
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
  ]);
  assert.deepEqual(expectedDates("2026-01-15", "2026-10-15", "quarter"), [
    "2026-01-15",
    "2026-04-15",
    "2026-07-15",
    "2026-10-15",
  ]);
  assert.deepEqual(expectedDates("2026-02-23", "2026-03-09", "week"), ["2026-02-23", "2026-03-02", "2026-03-09"]);
  assert.deepEqual(expectedDates("2026-02-27", "2026-03-01", "day"), ["2026-02-27", "2026-02-28", "2026-03-01"]);
  // The made-up year: a list every month, and July's never came.
  const { makeYear } = await import("../docs/examples/a-year-of-reports/make");
  const { loadSchema } = await import("../src/schema");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const schema = loadSchema("price_list");
  for (const m of await makeYear()) if (m.path) await reader.read({ file: m.path, schema, map: m.map });
  assert.deepEqual(
    [reader.gaps(schema).noFile, reader.gaps(schema, "month").noFile, reader.gaps(schema, "quarter").noFile],
    [[], ["2026-07-01"], ["2026-07-01"]],
  );
  assert.deepEqual(reader.gaps(schema, ["2026-12-01", "2027-01-01"]).noFile, ["2027-01-01"]);
  reader.close();
});

test("task 094: a schema that changed since the last read is said on the read; earlier readings keep what they had, and the series converts a changed unit", async () => {
  const { parseSchema } = await import("../src/schema");
  const v1 = parseSchema({
    name: "stock",
    row: "one part",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "weight", type: "number", unit: "kg" },
      { name: "colour", type: "text" },
      { name: "qty", type: "integer" },
    ],
  });
  const v2 = parseSchema({
    name: "stock",
    row: "one part",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "weight", type: "number", unit: "lbs" },
      { name: "qty", type: "number" },
      { name: "grade", type: "enum", values: ["a", "b"] },
    ],
  });
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const csv = (name: string, day: string, rows: string, schema: typeof v1, more: Record<string, unknown> = {}) =>
    reader.read({
      file: { name, bytes: Buffer.from(`code,kilos,colour,qty\n${rows}`) },
      schema,
      map: {
        schema: "stock",
        reportDate: day,
        columns: { sku: "code", weight: { heading: "kilos", unit: "kg" }, qty: "qty", ...more },
      },
    });
  const jan = await csv("jan.csv", "2026-01-01", "A-1,2,red,4\n", v1, { colour: "colour" });
  const feb = await csv("feb.csv", "2026-02-01", "A-1,2.5,red,5\n", v1, { colour: "colour" });
  assert.equal([...jan.flags, ...feb.flags].filter((f) => f.includes("has changed")).length, 0);
  // The schema is changed: weight now in pounds, colour gone, qty retyped, grade new.
  const mar = await csv("mar.csv", "2026-03-01", "A-1,3,blue,6\n", v2);
  const said = mar.flags.filter((f) => f.startsWith("the schema stock has changed since it was last read against: "));
  assert.equal(said.length, 4);
  for (const part of [
    '"qty" was integer and is now number; earlier readings hold values of the old type',
    '"weight" was stored in kg and is now stored in lbs; in the series, earlier figures are converted where the unit table can',
    'the field "colour" was taken out; earlier readings still hold it',
    'the field "grade" is new; earlier readings do not state it',
  ])
    assert.ok(
      said.some((f) => f.includes(part)),
      part,
    );
  // Said once: the next read under the same schema does not repeat it.
  assert.equal(
    (await csv("apr.csv", "2026-04-01", "A-1,3.5,blue,7\n", v2)).flags.filter((f) => f.includes("has changed")).length,
    0,
  );
  // The series, in today's unit: January's 2 kg is 4.409245 lbs; March's 3 kg, read when the field was already in pounds, likewise.
  const s = reader.series(v2);
  assert.deepEqual(
    s.map((r) => [r.date, r.cells.weight.value, r.cells.weight.unit, r.cells.weight.raw]),
    [
      ["2026-01-01", 4.409245, "lbs", "2"],
      ["2026-02-01", 5.511557, "lbs", "2.5"],
      ["2026-03-01", 6.613868, "lbs", "3"],
      ["2026-04-01", 7.716179, "lbs", "3.5"],
    ],
  );
  // The reading itself is as it was read: January's is still 2 kg on file.
  assert.deepEqual(
    reader
      .history(v2, "a-1")
      .map((h) => (h.cells as Record<string, { value: unknown; unit: unknown }>).weight)
      .at(-1),
    { value: 2, unit: "kg", basis: null, raw: "2", page: 1, cell: "B2" },
  );
  // A changed key is said in the plainest words: old rows will not meet new ones.
  const v3 = parseSchema({ ...v2, key: ["sku", "grade"] });
  assert.ok(reader.store.schemaChanges(v3).some((c) => c.includes("the key was sku and is now sku + grade")));
  reader.close();
});
