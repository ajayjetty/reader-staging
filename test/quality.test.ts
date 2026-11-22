/**
 * RULES THE CODE IS HELD TO, each proved on the stored result. These are not features; they are promises a person adopting
 * Reader relies on: stored values are typed, nothing long is cut short, a cut-off answer is never taken for a whole one.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { endedShort, PAGE_TOKENS_MOST } from "../src/model/anthropic";
import { parseSchema } from "../src/schema";
import { tmp } from "./helpers";

const columns = (reader: Awaited<ReturnType<typeof openReader>>, table: string) =>
  reader.store.db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string; type: string }>;

test("every stored value has a real type: a rows table is typed by its schema, and every other table is a known system table", async () => {
  const EVERY = parseSchema({
    name: "every_type",
    row: "one thing",
    key: ["code"],
    fields: [
      { name: "code", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
      { name: "count", type: "integer" },
      { name: "stocked", type: "boolean" },
      { name: "seen", type: "date" },
      { name: "grade", type: "text", values: ["a", "b"] },
    ],
  });
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "t.csv", bytes: Buffer.from("code,price,count,stocked,seen,grade\nX-1,2.50,3,yes,2026-10-01,a\n") },
    schema: EVERY,
    map: {
      schema: "every_type",
      columns: {
        code: "code",
        price: { heading: "price", unit: "usd_per_each" },
        count: "count",
        stocked: { heading: "stocked", yes: ["yes"], no: ["no"] },
        seen: "seen",
        grade: "grade",
      },
    },
  });
  assert.equal(r.status, "saved");
  // THE CONTRACT: a figure in a number column, a count in an integer column, with unit, basis, words and place beside each.
  const cols = new Map(columns(reader, "rows_every_type").map((c) => [c.name, c.type]));
  assert.deepEqual(
    ["code", "price", "count", "stocked", "seen", "grade"].map((f) => cols.get(f)),
    ["TEXT", "REAL", "INTEGER", "INTEGER", "TEXT", "TEXT"],
  );
  for (const f of EVERY.fields)
    assert.deepEqual(
      ["unit", "basis", "raw", "page", "cell", "file", "by"].map((c) => cols.get(`${f.name}__${c}`)),
      ["TEXT", "TEXT", "TEXT", "INTEGER", "TEXT", "TEXT", "TEXT"],
      f.name,
    );
  // What SQLite actually holds is of that type, not words to be parsed later.
  const held = reader.store.db
    .prepare(
      'SELECT typeof(price) AS price, typeof(count) AS count, typeof(stocked) AS stocked, price__unit AS unit FROM "rows_every_type"',
    )
    .get();
  assert.deepEqual(
    { ...(held as object) },
    { price: "real", count: "integer", stocked: "integer", unit: "usd_per_each" },
  );
  // EVERY OTHER TABLE is on this list. A new table fails here until someone decides what it is.
  const SYSTEM = [
    "comments",
    "conflicts",
    "corrections",
    "documents",
    "held",
    "page_runs",
    "pages",
    "parsers",
    "reading_values",
    "readings",
    "runs",
    "schemas_seen",
  ];
  const tables = (
    reader.store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{
      name: string;
    }>
  ).map((t) => t.name);
  assert.deepEqual(
    tables.filter((t) => !t.startsWith("rows_")),
    SYSTEM,
  );
  reader.close();
});

test("a long read is not cut short: every one of 20,000 rows, the first and the last, is stored, and a long value is kept whole", async () => {
  const PARTS = parseSchema({
    name: "parts",
    row: "one part",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "what", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
    ],
  });
  const N = 20_000;
  const long = "A very long description. ".repeat(400).trim(); // 9,999 characters
  const lines = ["code,what,cost"];
  for (let i = 1; i <= N; i++) lines.push(`P-${i},${i === N ? long : `Part ${i}`},${(i / 100).toFixed(2)}`);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "long.csv", bytes: Buffer.from(lines.join("\n")) },
    schema: PARTS,
    map: { schema: "parts", columns: { sku: "code", what: "what", price: { heading: "cost", unit: "usd_per_each" } } },
  });
  assert.equal(r.status, "saved");
  const rows = reader.rows(PARTS);
  assert.equal(rows.length, N);
  const by = new Map(rows.map((x) => [x.sku, x]));
  assert.deepEqual(
    [by.get("P-1")!.price, by.get(`P-${N}`)!.price, by.get(`P-${N}`)!.price__cell],
    [0.01, N / 100, `C${N + 1}`],
  );
  assert.equal(by.get(`P-${N}`)!.what, long);
  assert.equal(String(by.get(`P-${N}`)!.what__raw).length, long.length);
  reader.close();
});

test("a model message that did not end whole is never taken for a whole one", () => {
  // Ended whole: nothing to say.
  for (const whole of ["end_turn", "stop_sequence", "tool_use", "pause_turn", null])
    assert.equal(endedShort(whole, PAGE_TOKENS_MOST), null);
  // A refusal is a refusal.
  assert.deepEqual(endedShort("refusal", PAGE_TOKENS_MOST), {
    said: "the model declined to read this file",
    refused: true,
  });
  // Cut off at the size limit: said, with the limit.
  assert.deepEqual(endedShort("max_tokens", PAGE_TOKENS_MOST), {
    said: "the model's message was cut off at the most it may write at once (32,000 tokens)",
    refused: false,
  });
  // A reason this code has never heard of is not assumed to be fine.
  assert.match(endedShort("some_new_reason", 1)!.said, /ended early \(the vendor's reason: some_new_reason\)/);
});

test("no test can reach outside this machine: a connection to another host is refused before it is made", async () => {
  const net = await import("node:net");
  assert.throws(() => net.connect({ host: "example.invalid", port: 443 }), /Tests use no network/);
});

test("a reading's values are held typed in their own table, one column per type, and go when the file is forgotten", async () => {
  const P = parseSchema({
    name: "typed_parts",
    row: "one part",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
      { name: "stocked", type: "boolean" },
    ],
  });
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  await reader.read({
    file: { name: "t.csv", bytes: Buffer.from("code,cost,have\nX-1,2.50,Y\nX-2,ask,N\n") },
    schema: P,
    map: {
      schema: "typed_parts",
      columns: {
        sku: "code",
        price: { heading: "cost", unit: "usd_per_each" },
        stocked: { heading: "have", yes: ["Y"], no: ["N"] },
      },
    },
  });
  const held = reader.store.db
    .prepare(
      "SELECT field, typeof(value_text) t, typeof(value_number) n, value_number, value_boolean, unit, raw, cell FROM reading_values ORDER BY reading_id, field",
    )
    .all()
    .map((r) => ({ ...r }));
  assert.equal(held.length, 6);
  assert.deepEqual(held[0], {
    field: "price",
    t: "null",
    n: "real",
    value_number: 2.5,
    value_boolean: null,
    unit: "usd_per_each",
    raw: "2.50",
    cell: "B2",
  });
  assert.equal(held[2].value_boolean, 1);
  // "ask" is no price: no value in any column, its words kept.
  assert.deepEqual([held[3].field, held[3].n, held[3].t, held[3].raw], ["price", "null", "null", "ask"]);
  reader.forget("t.csv");
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM reading_values").get() as { n: number }).n, 0);
  reader.close();
});

test("the log is one JSON object a line and holds only what it is given: no value, no text", async () => {
  const { logLine } = await import("../src/log");
  const o = JSON.parse(logLine("info", "request", { path: "/api/rows", status: 200, ms: 3 }));
  assert.deepEqual([o.level, o.event, o.path, o.status, o.ms], ["info", "request", "/api/rows", 200, 3]);
  assert.ok(!Number.isNaN(Date.parse(o.at)));
});
