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
        stocked: "stocked",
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

/** A stand-in for the network under the vendor's real client: uploads are taken, and the model's stream says nothing, ever. */
function silentVendor(seen: string[]): typeof fetch {
  return async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    // The vendor's client asks fetch for an empty data: address once, to see what this runtime supports. Not a call out.
    if (url.startsWith("data:")) return fetch(input, init);
    seen.push(`${method} ${new URL(url).pathname}`);
    const reply = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json", "request-id": "made-up" },
      });
    if (method === "POST" && url.includes("/v1/files"))
      return reply({
        id: `file_made_up_${seen.length}`,
        type: "file",
        filename: "made-up",
        mime_type: "text/plain",
        size_bytes: 1,
        created_at: "2026-11-21T00:00:00Z",
        downloadable: false,
      });
    if (method === "DELETE") return reply({ id: "file_made_up", type: "file_deleted" });
    // The model's stream: opened, and then nothing. It ends only when the caller gives up.
    const signal = init?.signal;
    return new Response(
      new ReadableStream({
        start(c) {
          signal?.addEventListener("abort", () => c.error(signal.reason ?? new Error("aborted")), { once: true });
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream", "request-id": "made-up" } },
    );
  };
}

test("a model call that hangs is given up after the set time, with a sentence that says so, and its uploaded copy is deleted", async () => {
  const { anthropicModel } = await import("../src/model/anthropic");
  const before = process.env.READER_STUCK_MS;
  process.env.READER_STUCK_MS = "300";
  const seen: string[] = [];
  // In real use the open connection keeps the process alive while the timer waits. Here nothing is open, so this does.
  const keepAlive = setInterval(() => undefined, 50);
  try {
    const model = anthropicModel({ fetch: silentVendor(seen), apiKey: "made-up-not-a-key" });
    const t0 = Date.now();
    await assert.rejects(
      model.sandbox({
        instruction: "made-up instruction",
        file: { name: "list.csv", sandboxName: "list.csv", bytes: Buffer.from("code,cost\nA-1,1\n") },
        extra: [],
        schema: parseSchema({ name: "parts", row: "one part", key: ["sku"], fields: [{ name: "sku", type: "text" }] }),
        pages: [],
        signal: new AbortController().signal,
        onStep: () => undefined,
      }),
      (e: Error) => {
        assert.match(
          e.message,
          /the model's connection said nothing for 0 s and the call was given up as stuck \(READER_STUCK_MS/,
        );
        return true;
      },
    );
    // Given up near the set time, not after the client's own long timeout.
    assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
    // What was sent: the file, then the call; and the copy was asked to be deleted when the call ended.
    assert.deepEqual(
      seen.map((s) => s.replace(/_\d+$/, "")),
      ["POST /v1/files", "POST /v1/messages", "DELETE /v1/files/file_made_up"],
    );
  } finally {
    clearInterval(keepAlive);
    if (before === undefined) delete process.env.READER_STUCK_MS;
    else process.env.READER_STUCK_MS = before;
  }
});
