import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bestRound, extract, pageRowsOf, roundsCap, tooManyFlagged, type SandboxFile } from "../src/extract";
import { REPORT_FILE, ROWS_FILE, type Round } from "../src/handback";
import { openReader, standInModel } from "../src/index";
import { loadSchema } from "../src/schema";
import { Store } from "../src/store";
import { fakeModel, FILES, line, PARTS, tmp } from "./helpers";

const round = (n: number, failures: number | null, zero: number[] = []): Round => ({
  round: n,
  started_at: n,
  ended_at: n + 1,
  unparsed_lines: 0,
  pages_with_zero_rows: zero,
  extracted_rows: 1,
  failures,
});
const rep = (rounds: Round[], more: Record<string, unknown> = {}) => ({ pages: 1, rounds, flagged_pages: [], ...more });
const noCache = { get: () => null, keep: () => undefined };
const run = (
  model: ReturnType<typeof fakeModel>,
  pages = 1,
  cache = noCache as Parameters<typeof extract>[0]["cache"],
) =>
  extract({
    schema: PARTS,
    model,
    fileName: "f.pdf",
    bytes: Buffer.from("x"),
    fingerprint: "fp",
    cache,
    pages: Array.from({ length: pages }, (_, i) => ({ pageNo: i + 1, text: `page ${i + 1}` })),
    signal: new AbortController().signal,
    onStep: () => undefined,
  });

test("the best round is the one with the fewest failures, the earliest of equals", () => {
  assert.equal(bestRound([round(1, 3), round(2, 1), round(3, 1)])?.round, 2);
  assert.equal(bestRound([round(1, null), round(2, 4)])?.round, 2);
  assert.equal(bestRound([round(2, null), round(1, null)])?.round, 1);
  assert.equal(bestRound([]), undefined);
});

test("too many flagged pages: over ten, or over a fifth of a document longer than five pages", () => {
  assert.deepEqual(
    [
      tooManyFlagged(1, 2),
      tooManyFlagged(2, 5),
      tooManyFlagged(2, 10),
      tooManyFlagged(3, 10),
      tooManyFlagged(11, 400),
      tooManyFlagged(10, 400),
    ],
    [false, false, false, true, true, false],
  );
});

test("the loop's cap ends the call at the round limit and hands back the newest files", async () => {
  const files: Record<string, SandboxFile> = {
    r1: { name: REPORT_FILE, text: JSON.stringify(rep([round(1, 2)])) },
    rows1: { name: ROWS_FILE, text: "one" },
    other: { name: "notes.txt", text: "x" },
    r2: { name: REPORT_FILE, text: JSON.stringify(rep([round(1, 2), round(2, 0)])) },
    rows2: { name: ROWS_FILE, text: "two" },
  };
  let ended: Error | null = null;
  const cap = roundsCap({
    name: async (id) => files[id].name,
    download: async (id) => files[id],
    abort: (why) => {
      ended = why;
    },
    log: () => undefined,
    roundsMost: 1,
    minutesMs: 60_000,
  });
  cap.onResult(["r1", "rows1", "other"]);
  cap.onResult(["r1", "r2", "rows2"]);
  const back = await cap.handBack();
  cap.stop();
  assert.deepEqual(cap.hit, { by: "rounds", rounds: 2 });
  assert.match(String(ended), /cap \(rounds\)/);
  assert.deepEqual(
    back.map((f) => [f.name, f.text.slice(0, 3)]),
    [
      [ROWS_FILE, "two"],
      [REPORT_FILE, '{"p'],
    ],
  );
});

test("the loop's cap ends a call that hands back no round in time, and one that runs past its minutes", async () => {
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const quiet = roundsCap({
    name: async () => "",
    download: async () => ({ name: "", text: "" }),
    abort: () => undefined,
    log: () => undefined,
    roundsMost: 3,
    minutesMs: 20,
  });
  await wait(60);
  assert.deepEqual(quiet.hit, { by: "no-round", rounds: 0 });
  quiet.stop();
  const slow = roundsCap({
    name: async () => REPORT_FILE,
    download: async () => ({ name: REPORT_FILE, text: JSON.stringify(rep([round(1, 5)])) }),
    abort: () => undefined,
    log: () => undefined,
    roundsMost: 3,
    minutesMs: 30,
  });
  slow.onResult(["a"]);
  await wait(90);
  assert.deepEqual(slow.hit, { by: "minutes", rounds: 1 });
  slow.stop();
});

test("a flagged page is read one at a time and its rows replace the parser's; a failed page read keeps the parser's rows", async () => {
  const two = [line("A", 1), line("B", 2).replace('"page":1', '"page":2')].join("\n");
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const got = await run(
    fakeModel({
      rows: two,
      report: rep([round(1, 1, [2])], { pages: 2 }),
      calls,
      page: () => `Here are the lines:\n${line("C", 3)}\n${line("D", 4)}`,
    }),
    2,
  );
  assert.deepEqual(
    got.rows.map((r) => [r.cells.sku.value, r.page]),
    [
      ["A", 1],
      ["C", 2],
      ["D", 2],
    ],
  );
  assert.deepEqual([got.fromFallback, got.fallbackPages, calls.page], [[false, true, true], [2], [2]]);
  const kept = await run(
    fakeModel({ rows: two, report: rep([round(1, 1, [2])], { pages: 2 }), page: () => "I could not read it." }),
    2,
  );
  assert.deepEqual(
    kept.rows.map((r) => r.cells.sku.value),
    ["A", "B"],
  );
  assert.match(kept.flags.join("\n"), /page 2: the page read gave no lines; the parser's rows of page 2 are kept/);
  assert.deepEqual(pageRowsOf(PARTS, 4, '{"no_rows": true}', []), { rows: [] });
});

test("too many flagged pages: no page is read, the read is for review, and its parser is not kept", async () => {
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  let keptParser = false;
  const got = await run(
    fakeModel({ rows: line("A", 1), report: rep([round(1, 3, [2, 3, 4])], { pages: 10 }), calls }),
    10,
    {
      get: () => null,
      keep: () => {
        keptParser = true;
      },
    },
  );
  assert.deepEqual(
    [got.needsReview, got.flaggedPages, got.fallbackPages, calls.page, keptParser],
    [true, [2, 3, 4], [], [], false],
  );
});

test("nothing handed back fails the read; a document with no rows is not a failure", async () => {
  await assert.rejects(run(fakeModel({ rows: null })), /handed back no rows.jsonl/);
  const none = await run(fakeModel({ rows: "", report: rep([round(1, 0)], { no_rows: true }) }));
  assert.equal(none.rows.length, 0);
  assert.equal(none.report.no_rows, true);
});

test("the four example files, read with the stand-in model: the values, the cache, the fallback, the conflicts", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const schema = loadSchema("price_list");
  const read = (f: string, sourceKind: string) => reader.read({ file: join(FILES, f), schema, sourceKind });
  const a = await read("1-price-list-brindlewick.pdf", "supplier_price_list");
  assert.deepEqual([a.status, a.rows.length, a.stored, a.cacheHit, a.conflicts.length], ["saved", 11, 11, false, 0]);
  assert.match(a.flags.join("\n"), /category "shims" is not one of/);
  const b = await read("2-stock-export-quorrin.xlsx", "supplier_sheet");
  assert.deepEqual([b.status, b.rows.length, b.cacheHit], ["saved", 8, false]);
  const c = await read("3-price-survey.pdf", "survey");
  assert.deepEqual([c.status, c.rows.length, c.stored, c.fallbackPages], ["saved", 6, 4, [2]]);
  assert.equal(c.conflicts.filter((x) => x.kind === "within_file").length, 2);
  const d = await read("4-price-list-brindlewick-november.pdf", "supplier_price_list");
  assert.deepEqual([d.status, d.rows.length, d.cacheHit], ["saved", 8, true]);

  const rows = new Map(reader.rows(schema).map((r) => [r.sku, r]));
  assert.equal(rows.size, 24);
  const cell = (sku: string, f: string) => {
    const r = rows.get(sku)!;
    return [r[f], r[`${f}__unit`], r[`${f}__raw`], r[`${f}__page`], r[`${f}__file`]];
  };
  // A weight printed in pounds is stored in kilograms; the raw keeps what was printed.
  assert.deepEqual(cell("BW-1003", "weight"), [0.997903, "kg", "2.2 lb", 1, "1-price-list-brindlewick.pdf"]);
  // Words where a price goes: no value, the words kept. Never a guess.
  assert.deepEqual(cell("BW-2003", "unit_price"), [null, null, "Call for quote", 2, "1-price-list-brindlewick.pdf"]);
  assert.deepEqual(cell("QH-0104", "unit_price").slice(0, 3), [null, null, "TBD"]);
  // Not printed at all: not stated.
  assert.deepEqual(cell("BW-3002", "weight"), [null, null, "Not stated", null, null]);
  assert.deepEqual(cell("BW-9001", "category").slice(0, 3), [null, null, "Shims"]);
  // The newest file's price shows; the fields it leaves out come from the file that states them.
  assert.deepEqual(cell("BW-1001", "unit_price"), [
    0.19,
    "usd_per_each",
    "$0.19",
    1,
    "4-price-list-brindlewick-november.pdf",
  ]);
  assert.deepEqual(cell("BW-1003", "unit_price").slice(0, 1).concat(cell("BW-1003", "unit_price")[4]), [
    0.42,
    "3-price-survey.pdf",
  ]);
  assert.deepEqual(cell("BW-1003", "pack_size"), [50, null, "50", 1, "1-price-list-brindlewick.pdf"]);
  // Two files of the same day: the more trusted kind of source shows.
  assert.deepEqual(cell("BW-1005", "unit_price"), [0.085, "usd_per_each", "0.085", 1, "2-stock-export-quorrin.xlsx"]);
  assert.equal(rows.get("BW-1005")!.unit_price__basis, "net");
  assert.equal(rows.get("QH-0302")!.in_stock, null);
  assert.equal(rows.get("BW-1001")!.in_stock, true);
  assert.deepEqual(
    (rows.get("QH-0301")!._extras as Record<string, { value: unknown }>).notes.value,
    "Price is per case of 60",
  );

  const conflicts = reader.conflicts(schema);
  assert.equal(conflicts.length, 12);
  const of = (key: string, f: string) =>
    conflicts.filter((x) => x.rowKey === key && x.field === f).map((x) => [x.kind, x.shown.value, x.other.value]);
  assert.deepEqual(of("bw-1003", "unit_price"), [["within_file", 0.42, 0.39]]);
  assert.deepEqual(of("bw-1001", "unit_price"), [
    ["across_files", 0.19, 0.2],
    ["across_files", 0.19, 0.18],
  ]);
  assert.match(
    conflicts.find((x) => x.rowKey === "bw-1005" && x.other.value === 0.09)!.why,
    /more trusted kind of source shows \(supplier_sheet over survey\)/,
  );
  assert.equal(reader.history(schema, "bw-1001").length, 3);

  // The same file again is the same document: its read is replaced, nothing is doubled.
  const again = await read("3-price-survey.pdf", "survey");
  assert.match(again.message, /read before/);
  assert.equal(reader.rows(schema).length, 24);
  assert.equal(reader.conflicts(schema).length, 12);

  // Out: CSV with every value's companions, JSON with the value's own shape.
  const csv = reader.export(schema, "csv").split("\n");
  assert.ok(csv[0].startsWith("sku,sku__unit,sku__basis,sku__raw,sku__page,sku__cell,sku__file,sku__by,description"));
  assert.equal(csv.length, 26);
  assert.equal(
    reader.export(schema, "csv", { plain: true }).split("\n")[0],
    "sku,description,category,pack_size,unit_price,weight,lead_time,in_stock,_file,_page,_source,_source_kind,_observed_on,_from_fallback,_extras",
  );
  const json = JSON.parse(reader.export(schema, "json")) as Array<Record<string, { value: unknown; raw: string }>>;
  assert.deepEqual(json.find((r) => r.sku.value === "BW-2003")!.unit_price, {
    value: null,
    unit: null,
    basis: "list",
    raw: "Call for quote",
    page: 2,
    cell: null,
    file: "1-price-list-brindlewick.pdf",
    by: null,
  });
  assert.deepEqual(
    reader.runs().map((r) => r.status),
    ["saved", "saved", "saved", "saved", "saved"],
  );
  reader.close();
});

test("files that cannot be read say why in one sentence, and store nothing", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const schema = loadSchema("price_list");
  const said = async (name: string, bytes: Buffer, s = schema) =>
    (await reader.read({ file: { name, bytes }, schema: s })).message;
  assert.match(await said("photo.png", Buffer.from("x")), /a kind of file that is not read/);
  assert.match(await said("old.xls", Buffer.from("x")), /older Excel file/);
  assert.match(await said("broken.xlsx", Buffer.from("not a workbook")), /could not be opened as a spreadsheet/);
  assert.match(await said("empty.txt", Buffer.from("  ")), /holds no text/);
  assert.match(
    await said("mine.csv", Buffer.from("sku,price\nA-1,2.00\nA-2,3.00")),
    /stand-in model only knows the example files/,
  );
  assert.match(
    await said("1.pdf", readFileSync(join(FILES, "1-price-list-brindlewick.pdf")), loadSchema("invoice_lines")),
    /stand-in model only knows/,
  );
  const kind = await reader.read({ file: join(FILES, "3-price-survey.pdf"), schema, sourceKind: "rumour" });
  assert.match(kind.message, /"rumour" is not one of the schema's kinds of source/);
  assert.equal(reader.rows(schema).length, 0);
  assert.ok(reader.runs().every((r) => r.status === "failed"));
  reader.close();
});

test("a read held for review saves nothing until it is released, and release makes no model call", async () => {
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const text = Array.from(
    { length: 10 },
    (_, i) => `page ${i + 1} has some words on it\n\n-- ${i + 1} of 10 --\n`,
  ).join("\n");
  const reader = await openReader({
    dataDir: tmp(),
    model: fakeModel({
      rows: [line("A", 1), line("B", 2)].join("\n"),
      report: rep([round(1, 3, [2, 3, 4])], { pages: 10, report_date: "2026-09-01" }),
      calls,
    }),
  });
  const r = await reader.read({ file: { name: "long.txt", bytes: Buffer.from(text) }, schema: PARTS });
  assert.equal(r.status, "review");
  assert.equal(reader.rows(PARTS).length, 0);
  assert.throws(() => reader.release(loadSchema("price_list"), r.runId!), /was read against the schema "parts"/);
  assert.equal(reader.release(PARTS, r.runId!).stored, 2);
  assert.deepEqual(
    reader.rows(PARTS).map((x) => [x.sku, x.price, x._observed_on]),
    [
      ["A", 1, "2026-09-01"],
      ["B", 2, "2026-09-01"],
    ],
  );
  assert.equal(calls.sandbox, 1);
  assert.throws(() => reader.release(PARTS, r.runId!), /holds nothing for review/);
  reader.close();
});

test("a parser is kept for a layout and a schema, sent back on the next read, and put right when it comes back changed", async () => {
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const dataDir = tmp();
  const reader = await openReader({ dataDir, model: fakeModel({ rows: line("A", 1), program: "v1", calls }) });
  const doc = (n: number) => ({ name: `d${n}.txt`, bytes: Buffer.from(`Parts list ${n}\nsku price\nA ${n}.00\n`) });
  await reader.read({ file: doc(1), schema: PARTS });
  const second = await reader.read({ file: doc(2), schema: PARTS });
  assert.deepEqual([calls.cached, second.cacheHit], [[false, true], true]);
  reader.close();
  const fixed = await openReader({ dataDir, model: fakeModel({ rows: line("A", 1), program: "v2", calls }) });
  await fixed.read({ file: doc(3), schema: PARTS });
  const kept = fixed.store.db.prepare("SELECT program, uses, fixed_at FROM parsers").all() as Array<{
    program: string;
    uses: number;
    fixed_at: string | null;
  }>;
  assert.deepEqual([kept.length, kept[0].program, kept[0].uses, kept[0].fixed_at != null], [1, "v2", 3, true]);
  // Another schema does not use this schema's parser.
  const other = { ...PARTS, name: "parts_two", fields: PARTS.fields.slice(0, 2) };
  await fixed.read({ file: doc(4), schema: other });
  assert.equal(calls.cached.at(-1), false);
  fixed.close();
});

test("a save that fails part way stores nothing of the document", async () => {
  const store = new Store(tmp());
  const doc = store.addDocument("a.txt", Buffer.from("a"), null);
  const runId = store.startRun(doc.id, PARTS, "test");
  const cell = (value: unknown) => ({ value, unit: null, basis: null, raw: String(value), page: 1 });
  const good = { page: 1, statedSource: null, cells: { sku: cell("A") }, extras: {} };
  const poison = { page: 1, statedSource: null, cells: { sku: cell("B"), price: cell(10n) }, extras: {} };
  assert.throws(
    () =>
      store.saveDocument({
        schema: PARTS,
        docId: doc.id,
        runId,
        rows: [good, poison] as never,
        fromFallback: [false, false],
        observedOn: null,
        sourceKind: null,
      }),
    /BigInt/,
  );
  assert.equal((store.db.prepare("SELECT COUNT(*) AS n FROM readings").get() as { n: number }).n, 0);
  assert.equal(store.rows(PARTS).length, 0);
  // A row with no key is its own row, never merged; a field added to the schema later gets its columns.
  store.saveDocument({
    schema: PARTS,
    docId: doc.id,
    runId,
    rows: [good, { ...good, cells: {} }, { ...good, cells: {} }] as never,
    fromFallback: [false, false, false],
    observedOn: "2026-01-01",
    sourceKind: null,
  });
  assert.equal(store.rows(PARTS).length, 3);
  const wider = { ...PARTS, fields: [...PARTS.fields, { name: "colour", type: "text" as const }] };
  assert.ok("colour__raw" in store.rows(wider)[0]);
  store.close();
});
