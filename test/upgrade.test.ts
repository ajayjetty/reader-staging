import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { parseSchema } from "../src/schema";
import { ADDED_COLUMNS } from "../src/store";
import { tmp } from "./helpers";

/** The schema of the rows in the old store: two fields, as the fixture's table has them. */
const OLD = parseSchema({
  name: "parts",
  row: "one part",
  key: ["sku"],
  fields: [
    { name: "sku", type: "text" },
    { name: "price", type: "number", units: ["usd_per_each"] },
  ],
});
const columns = (db: DatabaseSync, table: string) =>
  (db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map((c) => c.name);

test("a store made by version 0.1.0 is opened by today's code: its rows are as they were, and everything added since works on it", async () => {
  const dir = tmp();
  const old = new DatabaseSync(join(dir, "reader.db"));
  old.exec(readFileSync(join(import.meta.dirname, "fixtures", "store-0.1.0.sql"), "utf8"));
  // The old store has none of the columns added since.
  for (const [table, column] of ADDED_COLUMNS)
    assert.ok(!columns(old, table).includes(column), `${table}.${column} is in the 0.1.0 fixture; it should not be`);
  old.close();

  const reader = await openReader({ dataDir: dir, model: standInModel() });
  // WHAT WAS THERE IS STILL THERE, UNCHANGED: the document, its page, its run with its flag, its reading, its row.
  assert.deepEqual(
    reader.documents().map((d) => d.name),
    ["old-list.csv"],
  );
  assert.equal(reader.store.pageText("old-list.csv", 1), "code,cost\nOLD-1,4.00");
  const [run] = reader.runs();
  assert.deepEqual(
    [run.status, run.flags, run.usage, run.rows_stored],
    ["saved", ["a flag written by the old version"], null, 1],
  );
  const before = reader.rows(OLD);
  assert.deepEqual(
    before.map((r) => [r.sku, r.price, r.price__unit, r.price__raw, r.price__file]),
    [["OLD-1", 4, "usd_per_each", "4.00", "old-list.csv"]],
  );
  // The columns added since exist now, empty for the old row; nothing of the old row was rewritten.
  assert.deepEqual([before[0].price__cell, before[0].price__by], [null, null]);
  for (const [table, column] of ADDED_COLUMNS)
    assert.ok(columns(reader.store.db, table).includes(column), `${table}.${column}`);
  assert.deepEqual(
    reader
      .history(OLD, "old-1")
      .map((h) => [(h.cells as Record<string, { value: unknown }>).price.value, h.superseded_at]),
    [[4, null]],
  );

  // EVERYTHING ADDED SINCE WORKS ON THE OLD ROW: a newer file, a correction, a note, the series, a backup.
  const next = await reader.read({
    file: { name: "new-list.csv", bytes: Buffer.from("code,cost\nOLD-1,4.50\nNEW-2,1.00\n") },
    schema: OLD,
    map: {
      schema: "parts",
      reportDate: "2026-12-01",
      columns: { sku: "code", price: { heading: "cost", unit: "usd_per_each" } },
    },
  });
  assert.equal(next.status, "saved");
  assert.deepEqual(
    reader.rows(OLD).map((r) => [r.sku, r.price, r.price__file, r.price__cell]),
    [
      ["NEW-2", 1, "new-list.csv", "B3"],
      ["OLD-1", 4.5, "new-list.csv", "B2"],
    ],
  );
  assert.deepEqual(
    reader.conflicts(OLD).map((c) => [c.shown.value, c.other.value, c.other.file]),
    [[4.5, 4, "old-list.csv"]],
  );
  assert.deepEqual(
    reader.series(OLD).map((r) => [r.key, r.date, r.cells.price.value]),
    [
      ["new-2", "2026-12-01", 1],
      ["old-1", "2026-11-20", 4],
      ["old-1", "2026-12-01", 4.5],
    ],
  );
  reader.settle(OLD, "OLD-1", "price", { file: "old-list.csv" }, { who: "Sam" });
  assert.deepEqual(
    [
      reader.rows(OLD).find((r) => r.sku === "OLD-1")!.price,
      reader.rows(OLD).find((r) => r.sku === "OLD-1")!.price__by,
    ],
    [4, "settled"],
  );
  reader.comment(OLD, "OLD-1", "price", "Checked against the old list.", "Sam");
  reader.close();

  // Opened a second time: nothing is added twice, nothing is lost.
  const again = await openReader({ dataDir: dir, model: standInModel() });
  assert.deepEqual(
    [again.rows(OLD).length, again.documents().length, again.comments(OLD).length, again.corrections(OLD).length],
    [2, 2, 1, 1],
  );
  again.close();
});

test("a file read again does not wipe what it gave before: the earlier readings are kept, marked as superseded", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const map = (cost: string) => ({
    schema: "parts",
    reportDate: "2026-10-01",
    columns: { sku: "code", price: { heading: cost, unit: "usd_per_each" } },
  });
  const bytes = Buffer.from("code,cost,net\nA-1,1.00,0.90\nA-2,2.00,1.80\n");
  // Read once taking the list price, then the very same file again taking the net price (a better map for the same file).
  await reader.read({ file: { name: "list.csv", bytes }, schema: OLD, map: map("cost") });
  const second = await reader.read({ file: { name: "list.csv", bytes }, schema: OLD, map: map("net") });
  assert.match(second.message, /read before; this read replaces its earlier one/);
  // What shows, and what counts, is the second read.
  assert.deepEqual(
    reader.rows(OLD).map((r) => [r.sku, r.price]),
    [
      ["A-1", 0.9],
      ["A-2", 1.8],
    ],
  );
  assert.deepEqual(
    [reader.history(OLD, "a-1").length, reader.series(OLD).length, reader.conflicts(OLD).length],
    [1, 2, 0],
  );
  // The first read's readings are still on file, marked with when they were superseded. Nothing was deleted.
  const all = reader.history(OLD, "a-1", { superseded: true });
  assert.deepEqual(
    all.map((h) => [(h.cells as Record<string, { value: unknown }>).price.value, h.superseded_at != null]),
    [
      [0.9, false],
      [1, true],
    ],
  );
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM readings").get() as { n: number }).n, 4);
  // Each run still has the rows it gave, the replaced one too: a read can be scored after it was replaced.
  assert.deepEqual(
    reader.runs().map((r) => reader.store.readingsOfRun(r.id as number).map((x) => x.cells.price.value)),
    [
      [0.9, 1.8],
      [1, 2],
    ],
  );
  // A person asking for the file to be forgotten is the one thing that deletes readings, the superseded ones too.
  reader.forget("list.csv", { erase: true });
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM readings").get() as { n: number }).n, 0);
  reader.close();
});
