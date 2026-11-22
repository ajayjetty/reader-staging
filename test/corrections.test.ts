import assert from "node:assert/strict";
import { test } from "node:test";
import { openReader, standInModel, type Reader } from "../src/index";
import { CORRECTION_FILE } from "../src/store";
import { PARTS, tmp } from "./helpers";

const MAP = {
  schema: "parts",
  columns: { sku: "code", price: "cost", weight: "kilos", stocked: { heading: "stocked", yes: ["Yes"], no: ["No"] } },
};
const read = (reader: Reader, name: string, day: string, rows: string) =>
  reader.read({
    file: { name, bytes: Buffer.from(`code,cost,kilos,stocked\n${rows}`) },
    schema: PARTS,
    map: { ...MAP, reportDate: day },
  });
const row = (reader: Reader, sku = "A-1") => reader.rows(PARTS).find((r) => r.sku === sku)!;

test("tasks 069 and 070: a person's correction shows over every file, is kept with who and why, and never changes a reading", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\n");
  const id = reader.correct(
    PARTS,
    "a-1",
    "price",
    { value: 1.1 },
    { who: "Sam", why: "the supplier confirmed by phone" },
  );
  let r = row(reader);
  assert.deepEqual(
    [r.price, r.price__unit, r.price__file, r.price__by, r.price__page],
    [1.1, "usd_per_each", CORRECTION_FILE, "corrected", null],
  );
  // The other fields of the row, and the other rows, are as the file gave them.
  assert.deepEqual(
    [r.weight, r.weight__file, r.weight__by, row(reader, "A-2").price, row(reader, "A-2").price__by],
    [2, "october.csv", null, 5, null],
  );
  // The reading is untouched: the file still says 1.00.
  const history = reader.history(PARTS, "a-1");
  assert.deepEqual(
    history.map((h) => (h.cells as Record<string, { value: unknown }>).price.value),
    [1],
  );
  // The record: what, who, why, when, and what was showing before.
  const [c] = reader.corrections(PARTS);
  assert.deepEqual(
    [c.id, c.rowKey, c.field, c.kind, c.value, c.unit, c.was.value, c.was.raw, c.who, c.why, c.undoneAt],
    [id, "a-1", "price", "correct", 1.1, "usd_per_each", 1, "1.00", "Sam", "the supplier confirmed by phone", null],
  );
  // The file disagrees with the correction, and that is on record with which shows and why.
  const said = reader.conflicts(PARTS).filter((x) => x.rowKey === "a-1" && x.field === "price");
  assert.deepEqual(
    said.map((x) => [x.shown.value, x.shown.file, x.shown.source, x.other.value, x.other.file]),
    [[1.1, CORRECTION_FILE, "Sam", 1, "october.csv"]],
  );
  assert.match(said[0].why, /Sam corrected this on \d{4}-\d{2}-\d{2}; a person's correction shows over every file/);

  // A NEWER FILE IS READ: the correction still shows; the new file's price is recorded as disagreeing with it; its other fields show.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2.5,No\n");
  r = row(reader);
  assert.deepEqual(
    [r.price, r.price__by, r.weight, r.weight__file, r.stocked],
    [1.1, "corrected", 2.5, "november.csv", false],
  );
  assert.deepEqual(
    reader
      .conflicts(PARTS)
      .filter((x) => x.rowKey === "a-1" && x.field === "price")
      .map((x) => [x.shown.value, x.other.value, x.other.file])
      .sort(),
    [
      [1.1, 1, "october.csv"],
      [1.1, 1.3, "november.csv"],
    ],
  );
  // A file that agrees with the correction is no disagreement.
  await read(reader, "december.csv", "2026-12-01", "A-1,1.10,2.5,No\n");
  assert.equal(
    reader.conflicts(PARTS).filter((x) => x.rowKey === "a-1" && x.field === "price" && x.other.file === "december.csv")
      .length,
    0,
  );
  // The same file read again: the correction survives.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2.5,No\n");
  assert.deepEqual([row(reader).price, row(reader).price__by], [1.1, "corrected"]);
  // In the exports a corrected value says so.
  assert.equal(
    (
      JSON.parse(reader.export(PARTS, "json")) as Array<
        Record<string, { value: unknown; by: string | null; file: string | null }>
      >
    ).find((x) => x.sku.value === "A-1")!.price.by,
    "corrected",
  );
  reader.close();
});

test("task 079: a correction can be undone; it stays on the record, and the row goes back to what the files say", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  const first = reader.correct(PARTS, "A-1", "price", { value: 1.1 }, { who: "Sam" });
  const second = reader.correct(PARTS, "A-1", "price", { value: 1.2 }, { who: "Lee" });
  assert.equal(row(reader).price, 1.2);
  reader.undo(PARTS, second);
  // The earlier correction, still standing, shows again.
  assert.deepEqual([row(reader).price, row(reader).price__by], [1.1, "corrected"]);
  reader.undo(PARTS, first);
  assert.deepEqual(
    [row(reader).price, row(reader).price__file, row(reader).price__by, reader.conflicts(PARTS).length],
    [1, "october.csv", null, 0],
  );
  assert.deepEqual(
    reader.corrections(PARTS).map((c) => [c.value, c.who, c.undoneAt != null]),
    [
      [1.2, "Lee", true],
      [1.1, "Sam", true],
    ],
  );
  assert.throws(() => reader.undo(PARTS, first), /already undone/);
  assert.throws(() => reader.undo(PARTS, 999), /There is no correction 999/);
  reader.close();
});

test("task 069: a correction is checked like any value, and one that does not fit is refused with the reason", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  assert.throws(
    () => reader.correct(PARTS, "A-1", "price", { value: "about a dollar" }),
    /^Error: That correction cannot be used: price "about a dollar" is not a number\.$/,
  );
  assert.throws(
    () => reader.correct(PARTS, "A-1", "price", { value: 1, unit: "eur_per_each" }),
    /That correction cannot be used: .*"eur_per_each"/,
  );
  assert.throws(() => reader.correct(PARTS, "A-1", "colour", { value: "red" }), /"colour" is no field of parts/);
  assert.throws(() => reader.correct(PARTS, "Z-9", "price", { value: 1 }), /There is no row "Z-9"/);
  assert.throws(
    () => reader.correct(PARTS, "A-1", "sku", { value: "A-9" }),
    /part of the row's key and cannot be corrected/,
  );
  // Nothing was recorded, and nothing changed.
  assert.deepEqual([reader.corrections(PARTS).length, row(reader).price], [0, 1]);
  // A weight given in pounds is converted like any other; a yes-or-no and a correction to "no value" are taken.
  reader.correct(PARTS, "A-1", "weight", { value: 2.2, unit: "lbs" });
  reader.correct(PARTS, "A-1", "stocked", { value: false });
  reader.correct(
    PARTS,
    "A-1",
    "price",
    { value: null },
    { why: "the file's price is a misprint; the real one is not known" },
  );
  const r = row(reader);
  assert.deepEqual(
    [r.weight, r.weight__unit, r.stocked, r.price, r.price__raw, r.price__by],
    [0.997903, "kg", false, null, "Corrected to no value", "corrected"],
  );
  reader.close();
});

test("task 072: a confirmed value says so for as long as that value shows; when a newer file shows another, the mark comes off and it is said", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,ask,1,No\n");
  reader.confirm(PARTS, "A-1", "price", { who: "Sam" });
  assert.deepEqual(
    [row(reader).price, row(reader).price__file, row(reader).price__by, reader.corrections(PARTS)[0].kind],
    [1, "october.csv", "confirmed", "confirm"],
  );
  assert.throws(() => reader.confirm(PARTS, "A-2", "price"), /shows no value, so there is nothing to confirm/);
  // A newer file with the same price: still confirmed.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.00,2,Yes\n");
  assert.deepEqual([row(reader).price__file, row(reader).price__by], ["november.csv", "confirmed"]);
  // A newer file with another price: it shows, the mark is off, and the confirmed value is on record against it.
  await read(reader, "december.csv", "2026-12-01", "A-1,1.40,2,Yes\n");
  assert.deepEqual([row(reader).price, row(reader).price__by], [1.4, null]);
  const said = reader.conflicts(PARTS).find((x) => x.field === "price" && x.other.file === CORRECTION_FILE)!;
  assert.deepEqual([said.shown.value, said.other.value], [1.4, 1]);
  assert.match(said.why, /Sam confirmed the other value on .*; a file read since shows this one; check which is right/);
  reader.close();
});

test("a figure corrected with no unit given keeps the unit that shows, on a field that takes several", async () => {
  const { loadSchema } = await import("../src/schema");
  const { join } = await import("node:path");
  const { FILES } = await import("./helpers");
  const schema = loadSchema("price_list");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await reader.read({ file: join(FILES, "1-price-list-brindlewick.pdf"), schema });
  reader.correct(schema, "BW-1001", "unit_price", { value: 0.21 }, { who: "Sam" });
  const r = reader.rows(schema).find((x) => x.sku === "BW-1001")!;
  assert.deepEqual(
    [r.unit_price, r.unit_price__unit, r.unit_price__basis, r.unit_price__by],
    [0.21, "usd_per_each", "list", "corrected"],
  );
  // A value that shows none (words where a price goes) has no unit to keep: the unit must be said.
  assert.throws(
    () => reader.correct(schema, "BW-2003", "unit_price", { value: 9 }),
    /is a figure with no unit \(the field wants usd_per_each or usd_per_kg or usd_per_m\)\.$/,
  );
  reader.correct(schema, "BW-2003", "unit_price", { value: 9, unit: "usd_per_each" });
  assert.equal(reader.rows(schema).find((x) => x.sku === "BW-2003")!.unit_price, 9);
  // A corrected value has no box on any page: it came from a person.
  assert.equal(reader.box(schema, r._reading_id as number, "unit_price"), null);
  reader.close();
});

test("task 074: a disagreement is settled by choosing which file's value shows; it stays settled across re-reads, and a value no file had stated then stays open", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2,Yes\n");
  // By the trust order the newer file shows; the two disagree and nobody has settled it.
  assert.deepEqual(
    [row(reader).price, reader.conflicts(PARTS).map((c) => [c.field, c.shown.value, c.other.value, c.settled])],
    [1.3, [["price", 1.3, 1, undefined]]],
  );
  // A person says the older file is right.
  const id = reader.settle(
    PARTS,
    "A-1",
    "price",
    { file: "october.csv" },
    { who: "Sam", why: "the November figure is a typing slip" },
  );
  const r = row(reader);
  assert.deepEqual(
    [r.price, r.price__file, r.price__raw, r.price__cell, r.price__by],
    [1, "october.csv", "1.00", "B2", "settled"],
  );
  const [c] = reader.conflicts(PARTS);
  assert.deepEqual(
    [c.shown.value, c.shown.file, c.other.value, c.other.file, c.settled?.who, c.settled?.why],
    [1, "october.csv", 1.3, "november.csv", "Sam", "the November figure is a typing slip"],
  );
  // Read both files again: still settled, nothing doubled.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2,Yes\n");
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  assert.deepEqual(
    [row(reader).price, row(reader).price__by, reader.conflicts(PARTS).length, reader.conflicts(PARTS)[0].settled?.who],
    [1, "settled", 1, "Sam"],
  );
  // A third file states a value nobody had seen when the choice was made: the choice still shows, and that disagreement is open.
  await read(reader, "december.csv", "2026-12-01", "A-1,1.55,2,Yes\n");
  assert.equal(row(reader).price, 1);
  assert.deepEqual(
    reader
      .conflicts(PARTS)
      .map((x) => [x.other.value, !!x.settled])
      .sort(),
    [
      [1.3, true],
      [1.55, false],
    ],
  );
  // On record with the rest, and undoable: then the newest file shows again and nothing is settled.
  assert.deepEqual(
    reader.corrections(PARTS).map((x) => [x.kind, x.value, x.file, x.who]),
    [["settle", 1, "october.csv", "Sam"]],
  );
  reader.undo(PARTS, id);
  assert.deepEqual(
    [row(reader).price, row(reader).price__by, reader.conflicts(PARTS).some((x) => x.settled)],
    [1.55, null, false],
  );
  // What cannot be settled says why.
  assert.throws(
    () => reader.settle(PARTS, "A-1", "price", { file: "january.csv" }),
    /"january.csv" states no price for "A-1"\. The files that do: (\w+\.csv(, )?){3}\./,
  );
  assert.throws(
    () => reader.settle(PARTS, "A-1", "weight", { file: "october.csv" }),
    /states the same value; there is nothing to settle/,
  );
  assert.throws(() => reader.settle(PARTS, "Z-9", "price", { file: "october.csv" }), /There is no row "Z-9"/);
  reader.close();
});

test("task 074: a file that prints a row twice is settled by naming the source inside it; a correction settles every disagreement on its field", async () => {
  const { loadSchema } = await import("../src/schema");
  const { join } = await import("node:path");
  const { FILES } = await import("./helpers");
  const schema = loadSchema("price_list");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await reader.read({ file: join(FILES, "3-price-survey.pdf"), schema, sourceKind: "survey" });
  // The survey prints BW-1003 twice: 0.42 from one supplier, 0.39 from the other. The first printed shows.
  const open = reader.conflicts(schema).filter((c) => c.rowKey === "bw-1003");
  assert.deepEqual(open.map((c) => [c.field, c.kind, !!c.settled]).sort(), [
    ["lead_time", "within_file", false],
    ["unit_price", "within_file", false],
  ]);
  reader.settle(
    schema,
    "BW-1003",
    "unit_price",
    { file: "3-price-survey.pdf", source: "Pellham-Voss Fittings" },
    { who: "Sam" },
  );
  const r = reader.rows(schema).find((x) => x.sku === "BW-1003")!;
  assert.deepEqual([r.unit_price, r.unit_price__basis, r.unit_price__by, r.lead_time], [0.39, "net", "settled", 5]);
  assert.deepEqual(
    reader
      .conflicts(schema)
      .filter((c) => c.rowKey === "bw-1003")
      .map((c) => [c.field, !!c.settled])
      .sort(),
    [
      ["lead_time", false],
      ["unit_price", true],
    ],
  );
  // A correction on the other field settles its disagreement too.
  reader.correct(schema, "BW-1003", "lead_time", { value: 10 }, { who: "Sam" });
  assert.ok(
    reader
      .conflicts(schema)
      .filter((c) => c.rowKey === "bw-1003")
      .every((c) => c.settled?.who === "Sam"),
  );
  reader.close();
});

test("task 080: what a person changed, as a report: one line each, with what it was and what it is now", async () => {
  const { execFileSync } = await import("node:child_process");
  const { join } = await import("node:path");
  const dir = tmp();
  const reader = await openReader({ dataDir: dir, model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,ask,1,No\n");
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2,Yes\n");
  reader.settle(
    PARTS,
    "A-1",
    "price",
    { file: "october.csv" },
    { who: "Sam", why: "a slip, said the supplier", request: "made-up-request-7" },
  );
  reader.correct(PARTS, "A-2", "price", { value: 4.5, unit: "usd_per_each" }, { who: "=Lee" });
  reader.confirm(PARTS, "A-1", "weight", { who: "Sam" });
  reader.undo(PARTS, reader.corrections(PARTS)[0].id, { who: "Ana" });
  reader.close();
  const schemaFile = join(dir, "parts.json");
  (await import("node:fs")).writeFileSync(schemaFile, JSON.stringify(PARTS));
  const out = execFileSync(
    process.execPath,
    [join(import.meta.dirname, "..", "bin", "reader.mjs"), "corrections", "--schema", schemaFile, "--format", "csv"],
    { env: { ...process.env, READER_DATA: dir, READER_MODE: "standin" }, encoding: "utf8" },
  );
  const lines = out.trim().split("\n");
  assert.equal(
    lines[0],
    "number,when,who,what,row,field,was,was_printed_as,now,unit,chosen_from_file,why,undone_at,undone_by,request",
  );
  // The request that asked for a change is its last column; a change made with none named has none, not a made-up one.
  assert.ok(lines[3].endsWith(",made-up-request-7") && lines[2].endsWith(",") && lines[2].split(",").length === 15);
  // Taking a correction back is a change too: the report says when and who.
  assert.deepEqual([lines[1].split(",")[13], lines[2].split(",")[13]], ["Ana", ""]);
  assert.equal(lines.length, 4);
  const cells = lines.slice(1).map((l) => l.split(","));
  // Newest first: the confirmation (undone), the correction, the choice between files.
  assert.deepEqual(
    cells.map((c) => [c[2], c[3], c[4], c[5], c[6], c[8]]),
    [
      ["Sam", "confirmed", "a-1", "weight", "2", "2"],
      ["'=Lee", "corrected", "a-2", "price", "", "4.5"],
      ["Sam", "chose between files", "a-1", "price", "1.3", "1"],
    ],
  );
  assert.ok(
    cells[0][12].startsWith("20") &&
      cells[1][7] === "ask" &&
      cells[2][10] === "october.csv" &&
      lines[3].includes('"a slip, said the supplier"'),
  );
});

test("task 131: a file is forgotten with everything read from it; rows it fed are put together again from what is left; nothing of it stays on disk", async () => {
  const { existsSync, readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const dir = tmp();
  const reader = await openReader({ dataDir: dir, model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\n");
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,,Yes\nA-3,9.00,3,Yes\n");
  reader.correct(PARTS, "A-2", "price", { value: 5.5, unit: "usd_per_each" }, { who: "Sam" });
  assert.deepEqual(
    [reader.documents().map((d) => d.name), readdirSync(join(dir, "files")).length, reader.conflicts(PARTS).length],
    [["october.csv", "november.csv"], 2, 2],
  );
  // Forget November: A-3 was only in it and is gone; A-1 goes back to October's price; the disagreement between them is gone.
  const gone = reader.forget("november.csv", { erase: true });
  assert.deepEqual(gone, { file: "november.csv", readings: 2, rowsGone: 1, schemas: ["parts"], erased: true });
  const rows = new Map(reader.rows(PARTS).map((r) => [r.sku, r]));
  assert.deepEqual(
    [Array.from(rows.keys()), rows.get("A-1")!.price, rows.get("A-1")!.price__file, rows.get("A-1")!.weight],
    [["A-1", "A-2"], 1, "october.csv", 2],
  );
  // The person's correction of A-2 is the person's, and stays.
  assert.deepEqual([rows.get("A-2")!.price, rows.get("A-2")!.price__by], [5.5, "corrected"]);
  assert.deepEqual(
    [
      reader.documents().map((d) => d.name),
      readdirSync(join(dir, "files")).length,
      reader.history(PARTS, "a-1").length,
      reader.series(PARTS).some((r) => r.date === "2026-11-01"),
    ],
    [["october.csv"], 1, 1, false],
  );
  assert.equal(
    reader.conflicts(PARTS).filter((c) => c.other.file === "november.csv" || c.shown.file === "november.csv").length,
    0,
  );
  for (const table of ["pages", "runs", "readings"])
    assert.equal(
      (
        reader.store.db
          .prepare(
            `SELECT COUNT(*) AS n FROM ${table} t JOIN documents d ON d.id = t.doc_id WHERE d.name = 'november.csv'`,
          )
          .get() as { n: number }
      ).n,
      0,
    );
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM runs").get() as { n: number }).n, 1);
  assert.throws(() => reader.forget("november.csv", { erase: true }), /There is no file named "november.csv" on file/);
  // The same file read again afterwards is a new document, read afresh.
  const again = await read(reader, "november.csv", "2026-11-01", "A-1,1.30,,Yes\nA-3,9.00,3,Yes\n");
  assert.ok(again.status === "saved" && !again.message.includes("read before"));
  // Forget the other one: the last file that states A-2 is gone, so its row is gone; the correction is still on the record.
  reader.forget("october.csv", { erase: true });
  assert.deepEqual(
    [reader.rows(PARTS).map((r) => r.sku), reader.corrections(PARTS).length, existsSync(join(dir, "files"))],
    [["A-1", "A-3"], 1, true],
  );
  reader.close();
});

test("task 129: the same report saved twice (other bytes, the same text) is said on the read; nothing is merged or removed for it", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "prices.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  // Saved again by another program: other line ends and a trailing space, so other bytes; the same words.
  const again = await reader.read({
    file: { name: "prices-copy.csv", bytes: Buffer.from("code,cost,kilos,stocked\r\nA-1,1.00,2,Yes \r\n") },
    schema: PARTS,
    map: { ...MAP, reportDate: "2026-10-01" },
  });
  assert.equal(again.status, "saved");
  assert.ok(
    again.flags[0].startsWith('this file has the same text as "prices.csv", already on file'),
    again.flags.join("\n"),
  );
  assert.deepEqual(
    [reader.documents().length, reader.history(PARTS, "a-1").length, reader.conflicts(PARTS).length],
    [2, 2, 0],
  );
  // A file with other text says nothing of the kind; forgetting the copy leaves the first as it was.
  assert.equal(
    (await read(reader, "other.csv", "2026-11-01", "A-1,1.20,2,Yes\n")).flags.filter((f) => f.includes("same text"))
      .length,
    0,
  );
  reader.forget("prices-copy.csv", { erase: true });
  assert.equal(reader.history(PARTS, "a-1").length, 2);
  reader.close();
});

test("task 132: a backup is a whole copy, restored into an empty folder; it never writes over a store that is there", async () => {
  const { restoreBackup } = await import("../src/index");
  const { join } = await import("node:path");
  const { existsSync, readdirSync } = await import("node:fs");
  const live = tmp(),
    copy = join(tmp(), "backup"),
    back = join(tmp(), "restored");
  const reader = await openReader({ dataDir: live, model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\n");
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2,Yes\n");
  reader.correct(PARTS, "A-2", "price", { value: 5.5, unit: "usd_per_each" }, { who: "Sam" });
  const made = reader.backup(copy);
  // The originals, and the column map kept for the layout, are in it.
  assert.deepEqual(
    [made.files >= 3, existsSync(join(copy, "reader.db")), readdirSync(join(copy, "files")).length],
    [true, true, 2],
  );
  assert.throws(() => reader.backup(copy), /already holds a backup/);
  // After the backup, the live store goes on changing.
  reader.forget("november.csv", { erase: true });
  const before = { rows: reader.rows(PARTS).length, docs: reader.documents().length };
  reader.close();
  // Restored somewhere new: everything as it was at the moment of the backup.
  restoreBackup(copy, back);
  const restored = await openReader({ dataDir: back, model: standInModel() });
  assert.deepEqual(
    [
      restored.documents().map((d) => d.name),
      restored.rows(PARTS).map((r) => [r.sku, r.price, r.price__by]),
      restored.corrections(PARTS).length,
      restored.conflicts(PARTS).length > 0,
      restored.series(PARTS).length,
    ],
    [
      ["october.csv", "november.csv"],
      [
        ["A-1", 1.3, null],
        ["A-2", 5.5, "corrected"],
      ],
      1,
      true,
      3,
    ],
  );
  assert.ok(
    restored.store.originalOf("november.csv")!.toString().includes("1.30") &&
      restored.store.pageText("october.csv", 1)!.includes("5.00"),
  );
  restored.close();
  assert.deepEqual(before, { rows: 2, docs: 1 });
  // Never over a store that is there; never from a folder that is no backup.
  assert.throws(() => restoreBackup(copy, live), /already holds a store\. A backup is restored into an empty folder/);
  assert.throws(() => restoreBackup(tmp(), join(tmp(), "x")), /holds no backup/);
});

test("tasks 081 and 082: a note left on a value; every undisputed value of a file confirmed in one go, the disputed and the untyped left for a person", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,ask,1,No\n");
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2,Yes\nA-3,9.00,3,Yes\n");
  // A note changes nothing about the value, and is there for the next person.
  const n = reader.comment(PARTS, "A-1", "price", "Ask the supplier which month is right.", "Sam");
  reader.comment(PARTS, "a-1", "price", "They say November.", "Lee");
  assert.deepEqual(
    reader.comments(PARTS, "A-1", "price").map((c) => [c.id, c.who, c.said]),
    [
      [n, "Sam", "Ask the supplier which month is right."],
      [n + 1, "Lee", "They say November."],
    ],
  );
  assert.deepEqual(
    [
      reader.comments(PARTS).length,
      reader.comments(PARTS, "A-2").length,
      reader.rows(PARTS).find((r) => r.sku === "A-1")!.price__by,
    ],
    [2, 0, null],
  );
  assert.throws(() => reader.comment(PARTS, "A-1", "price", "   "), /A comment needs some words/);
  // A comment too long to take is refused with its length. It is never cut short.
  assert.throws(
    () => reader.comment(PARTS, "A-1", "price", "x".repeat(2001)),
    /A comment is at most 2000 characters; this one is 2001/,
  );
  assert.equal(reader.comments(PARTS).length, 2);
  assert.throws(() => reader.comment(PARTS, "Z-9", "price", "x"), /There is no row "Z-9"/);
  // November's values, confirmed in one go. A-1's price is disputed by October's list and is left; the rest of what shows from November is confirmed.
  const got = reader.confirmFile(PARTS, "november.csv", { who: "Sam" });
  assert.deepEqual(got.left, [
    { row: "a-1", field: "price", why: "another reading disagrees and nobody has settled it" },
  ]);
  const by = (sku: string) => {
    const r = reader.rows(PARTS).find((x) => x.sku === sku)!;
    return [r.price__by, r.weight__by, r.stocked__by];
  };
  assert.deepEqual(
    [got.confirmed, by("A-1"), by("A-3"), by("A-2")],
    [5, [null, "confirmed", "confirmed"], ["confirmed", "confirmed", "confirmed"], [null, null, null]],
  );
  // October's: A-2's price is words, and is left with the reason. Its other values show from October and are confirmed. A-1 shows from November now, so October confirms nothing of it.
  const oct = reader.confirmFile(PARTS, "october.csv");
  assert.deepEqual(
    [oct.confirmed, oct.left],
    [2, [{ row: "a-2", field: "price", why: 'the file prints "ask", which is no typed value' }]],
  );
  // Doing it again confirms nothing twice.
  assert.equal(reader.confirmFile(PARTS, "november.csv").confirmed, 0);
  assert.throws(() => reader.confirmFile(PARTS, "january.csv"), /There is no file named "january.csv"/);
  reader.close();
});
