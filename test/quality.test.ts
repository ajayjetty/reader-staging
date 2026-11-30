/**
 * RULES THE CODE IS HELD TO, each proved on the stored result. These are not features; they are promises a person adopting
 * Reader relies on: stored values are typed, nothing long is cut short, a cut-off answer is never taken for a whole one.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openReader, restoreBackup, standInModel } from "../src/index";
import { endedShort, PAGE_TOKENS_MOST } from "../src/model/anthropic";
import { parseSchema } from "../src/schema";
import { fakeModel, tmp } from "./helpers";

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
    "file_log",
    "held",
    "page_runs",
    "pages",
    "parsers",
    "queue",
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
  reader.forget("t.csv", { erase: true });
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM reading_values").get() as { n: number }).n, 0);
  reader.close();
});

test("the log is one JSON object a line and holds only what it is given: no value, no text", async () => {
  const { logLine } = await import("../src/log");
  const o = JSON.parse(logLine("info", "request", { path: "/api/rows", status: 200, ms: 3 }));
  assert.deepEqual([o.level, o.event, o.path, o.status, o.ms], ["info", "request", "/api/rows", 200, 3]);
  assert.ok(!Number.isNaN(Date.parse(o.at)));
});

test("a hostile model's output is only data: SQL, markup, a formula and an odd key are stored as words and go out harmless", async () => {
  const P = parseSchema({
    name: "hostile",
    row: "one",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "note", type: "text" },
      { name: "price", type: "number" },
    ],
  });
  const sql = `x'); DROP TABLE readings; --`;
  const markup = `<img src=x onerror=alert(1)>`;
  const formula = `=HYPERLINK("http://example.invalid","click")`;
  const cell = (v: unknown) => ({ value: v, unit: null, basis: null, raw: String(v), page: 1 });
  const rows =
    [
      { page: 1, sku: cell(sql), note: cell(markup), price: cell(1) },
      {
        page: 1,
        sku: cell("B-2"),
        note: cell(formula),
        price: cell("1; DROP TABLE runs"),
        extras: { 'x"; DROP TABLE documents; --': "extra" },
      },
      {
        page: 1,
        sku: cell("C-3"),
        note: { value: { nested: true }, raw: "odd", page: 999 },
        price: { value: "Infinity", raw: "inf", page: 1 },
      },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n") + "\nthis line is not JSON at all";
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows }) });
  const r = await reader.read({ file: { name: "h.txt", bytes: Buffer.from("made-up text") }, schema: P });
  assert.equal(r.status, "saved");
  // The database: every table still there, the hostile words stored as they came.
  const got = reader.rows(P);
  assert.deepEqual(got.map((x) => x.sku).sort(), [sql, "B-2", "C-3"].sort());
  assert.equal(got.find((x) => x.sku === sql)!.note, markup);
  assert.equal(reader.documents().length, 1);
  // A value of the wrong type is no value, with a flag.
  assert.equal(got.find((x) => x.sku === "B-2")!.price, null);
  assert.equal(got.find((x) => x.sku === "C-3")!.note, null);
  assert.equal(got.find((x) => x.sku === "C-3")!.price, null);
  assert.ok(r.flags.some((f) => f.includes("not a number")));
  assert.ok(r.flags.some((f) => /not whole JSON/.test(f)));
  // The CSV: a spreadsheet opening it does not run the formula.
  const csv = reader.export(P, "csv");
  assert.ok(csv.includes(`"'=HYPERLINK(`) || csv.includes(`'=HYPERLINK`), "the formula is defused");
  // The page: no value is ever written as markup.
  const js = readFileSync(join(import.meta.dirname, "..", "src", "web", "static", "app.js"), "utf8");
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/);
  reader.close();
});

test("the documented upgrade: a backup of an old store, the new code opens it, and restoring the backup gives the old store back", async () => {
  const dir = tmp(),
    saved = join(tmp(), "backup"),
    back = join(tmp(), "restored");
  const old = new DatabaseSync(join(dir, "reader.db"));
  old.exec(readFileSync(join(import.meta.dirname, "fixtures", "store-0.1.0.sql"), "utf8"));
  old.close();
  // Step 2 of UPGRADING.md, as the old version's command would do it: a whole copy.
  cpSync(dir, saved, { recursive: true });
  const P = parseSchema({
    name: "parts",
    row: "one part",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
    ],
  });
  const up = await openReader({ dataDir: dir, model: standInModel() });
  assert.deepEqual(
    up.rows(P).map((x) => x.sku),
    ["OLD-1"],
  );
  // The old reading has its typed copy now.
  assert.equal(
    (up.store.db.prepare("SELECT value_number AS n FROM reading_values WHERE field = 'price'").get() as { n: number })
      .n,
    4,
  );
  up.correct(P, "OLD-1", "price", { value: 9, unit: "usd_per_each" }, { who: "Sam" });
  up.close();
  // Going back: the backup into an empty folder holds what was there before the upgrade.
  restoreBackup(saved, back);
  const again = await openReader({ dataDir: back, model: standInModel() });
  assert.deepEqual(
    again.rows(P).map((x) => [x.sku, x.price]),
    [["OLD-1", 4]],
  );
  again.close();
});

test("forgetting is a mark and can be undone: the rows come back whole; only an explicit erase deletes", async () => {
  const P = parseSchema({
    name: "marks",
    row: "one",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
    ],
  });
  const map = (reportDate: string) => ({
    schema: "marks",
    reportDate,
    columns: { sku: "code", price: { heading: "cost", unit: "usd_per_each" } },
  });
  const dir = tmp();
  const reader = await openReader({ dataDir: dir, model: standInModel() });
  await reader.read({
    file: { name: "oct.csv", bytes: Buffer.from("code,cost\nA-1,1\n") },
    schema: P,
    map: map("2026-10-01"),
  });
  await reader.read({
    file: { name: "nov.csv", bytes: Buffer.from("code,cost\nA-1,2\nA-2,3\n") },
    schema: P,
    map: map("2026-11-01"),
  });
  const shown = () => reader.rows(P).map((r) => [r.sku, r.price, r.price__file]);
  const before = shown();
  const conflictsBefore = reader.conflicts(P).length;
  assert.equal(conflictsBefore, 1);
  const f = reader.forget("nov.csv");
  assert.deepEqual([f.erased, f.readings, f.rowsGone], [false, 2, 1]);
  assert.deepEqual(shown(), [["A-1", 1, "oct.csv"]]);
  assert.deepEqual(
    [reader.documents().map((d) => d.name), reader.conflicts(P).length, reader.series(P).length],
    [["oct.csv"], 0, 1],
  );
  // Marked: every reading and the original bytes are still there.
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM readings").get() as { n: number }).n, 3);
  assert.ok(reader.store.originalOf("nov.csv"));
  reader.unforget("nov.csv");
  assert.deepEqual(shown(), before);
  assert.deepEqual(
    [reader.documents().length, reader.conflicts(P).length, reader.series(P).length],
    [2, conflictsBefore, 3],
  );
  assert.throws(() => reader.unforget("nov.csv"), /not a forgotten file/);
  // An erase is for good, and says so if asked to come back.
  reader.forget("nov.csv", { erase: true });
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM readings").get() as { n: number }).n, 1);
  assert.throws(() => reader.unforget("nov.csv"), /not a forgotten file/);
  // Each act is on record, by number; an erased file's name is nowhere in that record.
  const acts = reader.store.db.prepare("SELECT * FROM file_log ORDER BY id").all() as Array<Record<string, unknown>>;
  assert.deepEqual(
    acts.map((a) => a.action),
    ["forget", "unforget", "erase"],
  );
  assert.ok(!JSON.stringify(acts).includes("nov.csv"));
  reader.close();
});

test("a choice of one file's value lapses when that file is forgotten, and an erase leaves nothing of the value chosen", async () => {
  const P = parseSchema({
    name: "choice",
    row: "one",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "price", type: "number", units: ["usd_per_each"] },
    ],
  });
  const map = (reportDate: string) => ({
    schema: "choice",
    reportDate,
    columns: { sku: "code", price: { heading: "cost", unit: "usd_per_each" } },
  });
  for (const erase of [false, true]) {
    const reader = await openReader({ dataDir: tmp(), model: standInModel() });
    await reader.read({
      file: { name: "oct.csv", bytes: Buffer.from("code,cost\nA-1,1.00\n") },
      schema: P,
      map: map("2026-10-01"),
    });
    await reader.read({
      file: { name: "nov.csv", bytes: Buffer.from("code,cost\nA-1,1.30\n") },
      schema: P,
      map: map("2026-11-01"),
    });
    reader.settle(P, "A-1", "price", { file: "oct.csv" }, { who: "Sam" });
    assert.deepEqual(
      reader.rows(P).map((r) => [r.price, r.price__file, r.price__by]),
      [[1, "oct.csv", "settled"]],
    );
    reader.forget("oct.csv", { erase });
    // The only file left states 1.30: that shows, from that file, and no disagreement names the file that is gone.
    assert.deepEqual(
      reader.rows(P).map((r) => [r.price, r.price__file, r.price__by]),
      [[1.3, "nov.csv", null]],
    );
    assert.ok(!JSON.stringify(reader.conflicts(P)).includes("oct.csv"));
    if (erase)
      assert.ok(!JSON.stringify(reader.store.db.prepare("SELECT cell FROM corrections").all()).includes('"value":1'));
    else {
      reader.unforget("oct.csv");
      assert.deepEqual(
        reader.rows(P).map((r) => [r.price, r.price__file, r.price__by]),
        [[1, "oct.csv", "settled"]],
      );
    }
    reader.close();
  }
});

test("forgetting a file whose rows state no key takes those rows away, and bringing it back returns them", async () => {
  const P = parseSchema({
    name: "loose",
    row: "one",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "what", type: "text" },
    ],
  });
  const cell = (v: string) => ({ value: v, unit: null, basis: null, raw: v, page: 1 });
  const rows = [
    { page: 1, what: cell("bolt") },
    { page: 1, what: cell("nut") },
  ]
    .map((r) => JSON.stringify(r))
    .join("\n");
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows }) });
  await reader.read({ file: { name: "l.txt", bytes: Buffer.from("made-up text") }, schema: P });
  assert.equal(reader.rows(P).length, 2);
  reader.forget("l.txt");
  assert.equal(reader.rows(P).length, 0);
  reader.unforget("l.txt");
  assert.deepEqual(
    reader
      .rows(P)
      .map((r) => r.what)
      .sort(),
    ["bolt", "nut"],
  );
  reader.close();
});

test("a read held for review because no round finished tells its caller what it cost", async () => {
  const reader = await openReader({
    dataDir: tmp(),
    model: {
      name: "made-up",
      sandbox: async () => ({
        files: [],
        callMs: 1,
        capped: { by: "no-round", rounds: 0 },
        usage: { calls: 1, inputTokens: 500, outputTokens: 20 },
      }),
      page: async () => "",
    },
  });
  const P = parseSchema({ name: "held", row: "one", key: ["sku"], fields: [{ name: "sku", type: "text" }] });
  const r = await reader.read({ file: { name: "h.txt", bytes: Buffer.from("made-up text") }, schema: P });
  assert.equal(r.status, "review");
  assert.deepEqual([r.usage.inputTokens, r.usage.outputTokens], [500, 20]);
  reader.close();
});

test("a command that shows rows says so when nothing has been read into the store", () => {
  const dir = tmp();
  const r = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "..", "bin", "reader.mjs"), "conflicts", "--schema", "price_list"],
    {
      env: { ...process.env, READER_DATA: dir, READER_MODE: "standin", ANTHROPIC_API_KEY: "" },
      encoding: "utf8",
    },
  );
  assert.equal(r.status, 0);
  assert.match(r.stderr, /No file has been read into .* yet \(set READER_DATA to use another\)/);
});
