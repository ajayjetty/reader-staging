import assert from "node:assert/strict";
import { test } from "node:test";
import { openReader, standInModel, type Reader } from "../src/index";
import { CORRECTION_FILE } from "../src/store";
import { PARTS, tmp } from "./helpers";

const MAP = { schema: "parts", columns: { sku: "code", price: "cost", weight: "kilos", stocked: "stocked" } };
const read = (reader: Reader, name: string, day: string, rows: string) => reader.read({ file: { name, bytes: Buffer.from(`code,cost,kilos,stocked\n${rows}`) }, schema: PARTS, map: { ...MAP, reportDate: day } });
const row = (reader: Reader, sku = "A-1") => reader.rows(PARTS).find((r) => r.sku === sku)!;

test("tasks 069 and 070: a person's correction shows over every file, is kept with who and why, and never changes a reading", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,5.00,1,No\n");
  const id = reader.correct(PARTS, "a-1", "price", { value: 1.1 }, { who: "Sam", why: "the supplier confirmed by phone" });
  let r = row(reader);
  assert.deepEqual([r.price, r.price__unit, r.price__file, r.price__by, r.price__page], [1.1, "usd_per_each", CORRECTION_FILE, "corrected", null]);
  // The other fields of the row, and the other rows, are as the file gave them.
  assert.deepEqual([r.weight, r.weight__file, r.weight__by, row(reader, "A-2").price, row(reader, "A-2").price__by], [2, "october.csv", null, 5, null]);
  // The reading is untouched: the file still says 1.00.
  const history = reader.history(PARTS, "a-1");
  assert.deepEqual(history.map((h) => (h.cells as Record<string, { value: unknown }>).price.value), [1]);
  // The record: what, who, why, when, and what was showing before.
  const [c] = reader.corrections(PARTS);
  assert.deepEqual([c.id, c.rowKey, c.field, c.kind, c.value, c.unit, c.was.value, c.was.raw, c.who, c.why, c.undoneAt], [id, "a-1", "price", "correct", 1.1, "usd_per_each", 1, "1.00", "Sam", "the supplier confirmed by phone", null]);
  // The file disagrees with the correction, and that is on record with which shows and why.
  const said = reader.conflicts(PARTS).filter((x) => x.rowKey === "a-1" && x.field === "price");
  assert.deepEqual(said.map((x) => [x.shown.value, x.shown.file, x.shown.source, x.other.value, x.other.file]), [[1.1, CORRECTION_FILE, "Sam", 1, "october.csv"]]);
  assert.match(said[0].why, /Sam corrected this on \d{4}-\d{2}-\d{2}; a person's correction shows over every file/);

  // A NEWER FILE IS READ: the correction still shows; the new file's price is recorded as disagreeing with it; its other fields show.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2.5,No\n");
  r = row(reader);
  assert.deepEqual([r.price, r.price__by, r.weight, r.weight__file, r.stocked], [1.1, "corrected", 2.5, "november.csv", false]);
  assert.deepEqual(reader.conflicts(PARTS).filter((x) => x.rowKey === "a-1" && x.field === "price").map((x) => [x.shown.value, x.other.value, x.other.file]).sort(), [[1.1, 1, "october.csv"], [1.1, 1.3, "november.csv"]]);
  // A file that agrees with the correction is no disagreement.
  await read(reader, "december.csv", "2026-12-01", "A-1,1.10,2.5,No\n");
  assert.equal(reader.conflicts(PARTS).filter((x) => x.rowKey === "a-1" && x.field === "price" && x.other.file === "december.csv").length, 0);
  // The same file read again: the correction survives.
  await read(reader, "november.csv", "2026-11-01", "A-1,1.30,2.5,No\n");
  assert.deepEqual([row(reader).price, row(reader).price__by], [1.1, "corrected"]);
  // In the exports a corrected value says so.
  assert.equal((JSON.parse(reader.export(PARTS, "json")) as Array<Record<string, { value: unknown; by: string | null; file: string | null }>>).find((x) => x.sku.value === "A-1")!.price.by, "corrected");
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
  assert.deepEqual([row(reader).price, row(reader).price__file, row(reader).price__by, reader.conflicts(PARTS).length], [1, "october.csv", null, 0]);
  assert.deepEqual(reader.corrections(PARTS).map((c) => [c.value, c.who, c.undoneAt != null]), [[1.2, "Lee", true], [1.1, "Sam", true]]);
  assert.throws(() => reader.undo(PARTS, first), /already undone/);
  assert.throws(() => reader.undo(PARTS, 999), /There is no correction 999/);
  reader.close();
});

test("task 069: a correction is checked like any value, and one that does not fit is refused with the reason", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\n");
  assert.throws(() => reader.correct(PARTS, "A-1", "price", { value: "about a dollar" }), /^Error: That correction cannot be used: price "about a dollar" is not a number\.$/);
  assert.throws(() => reader.correct(PARTS, "A-1", "price", { value: 1, unit: "eur_per_each" }), /That correction cannot be used: .*"eur_per_each"/);
  assert.throws(() => reader.correct(PARTS, "A-1", "colour", { value: "red" }), /"colour" is no field of parts/);
  assert.throws(() => reader.correct(PARTS, "Z-9", "price", { value: 1 }), /There is no row "Z-9"/);
  assert.throws(() => reader.correct(PARTS, "A-1", "sku", { value: "A-9" }), /part of the row's key and cannot be corrected/);
  // Nothing was recorded, and nothing changed.
  assert.deepEqual([reader.corrections(PARTS).length, row(reader).price], [0, 1]);
  // A weight given in pounds is converted like any other; a yes-or-no and a correction to "no value" are taken.
  reader.correct(PARTS, "A-1", "weight", { value: 2.2, unit: "lbs" });
  reader.correct(PARTS, "A-1", "stocked", { value: false });
  reader.correct(PARTS, "A-1", "price", { value: null }, { why: "the file's price is a misprint; the real one is not known" });
  const r = row(reader);
  assert.deepEqual([r.weight, r.weight__unit, r.stocked, r.price, r.price__raw, r.price__by], [0.997903, "kg", false, null, "Corrected to no value", "corrected"]);
  reader.close();
});

test("task 072: a confirmed value says so for as long as that value shows; when a newer file shows another, the mark comes off and it is said", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await read(reader, "october.csv", "2026-10-01", "A-1,1.00,2,Yes\nA-2,ask,1,No\n");
  reader.confirm(PARTS, "A-1", "price", { who: "Sam" });
  assert.deepEqual([row(reader).price, row(reader).price__file, row(reader).price__by, reader.corrections(PARTS)[0].kind], [1, "october.csv", "confirmed", "confirm"]);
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
  assert.deepEqual([r.unit_price, r.unit_price__unit, r.unit_price__basis, r.unit_price__by], [0.21, "usd_per_each", "list", "corrected"]);
  // A value that shows none (words where a price goes) has no unit to keep: the unit must be said.
  assert.throws(() => reader.correct(schema, "BW-2003", "unit_price", { value: 9 }), /is a figure with no unit \(the field wants usd_per_each or usd_per_kg or usd_per_m\)\.$/);
  reader.correct(schema, "BW-2003", "unit_price", { value: 9, unit: "usd_per_each" });
  assert.equal(reader.rows(schema).find((x) => x.sku === "BW-2003")!.unit_price, 9);
  // A corrected value has no box on any page: it came from a person.
  assert.equal(reader.box(schema, r._reading_id as number, "unit_price"), null);
  reader.close();
});
