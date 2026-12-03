/**
 * WHAT THE FIRST PAID GOLDEN RUN SHOWED (2026-11-30), each cause held by a test that failed before its fix. No call is made.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadGolden, runEval, scorecardMarkdown } from "../src/eval";
import { openReader } from "../src/index";
import { anthropicModel } from "../src/model/anthropic";
import { recordingModel, replayModel } from "../src/model/recorded";
import { parseSchema } from "../src/schema";
import { score } from "../src/score";
import { fakeVendor, type Sent } from "./fakeVendor";
import { fakeModel, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const M = parseSchema({
  name: "m",
  row: "one",
  key: ["tag", "measure"],
  fields: [
    { name: "tag", type: "text" },
    { name: "measure", type: "text" },
    { name: "reading", type: "number" },
    { name: "passed", type: "boolean" },
    { name: "who", type: "text" },
    { name: "place", type: "text" },
  ],
});
const cell = (v: string | number | boolean | null, raw?: string) => ({
  value: v,
  unit: null,
  basis: null,
  raw: raw ?? (v == null ? "Not stated" : String(v)),
  page: 1,
});
const row = (o: Record<string, ReturnType<typeof cell>>) => ({
  page: 1,
  statedSource: null,
  extras: {},
  cells: {
    tag: cell(null),
    measure: cell(null),
    reading: cell(null),
    passed: cell(null),
    who: cell(null),
    place: cell(null),
    ...o,
  },
});
const key = (rows: Array<Record<string, string | number | boolean | null>>) => ({ schema: "m", file: "f", rows });

test("scorer: a row that was not read earns nothing for the fields the file leaves unstated", () => {
  const s = score(M, key([{ tag: "P-1", measure: "Flow", reading: 2, passed: null, who: null, place: null }]), []);
  assert.deepEqual([s.right, s.missed, s.invented], [0, 3, 0]);
});

test("scorer: a row whose key field was read a little differently is one wrong value, not a row missed and a row invented", () => {
  const want = key([
    { tag: "P-1", measure: "Flow (bar)", reading: 2, passed: true, who: "Ana", place: null },
    { tag: "P-1", measure: "Heat (C)", reading: 9, passed: true, who: "Ana", place: null },
  ]);
  const got = [
    row({ tag: cell("P-1"), measure: cell("Flow"), reading: cell(2), passed: cell(true), who: cell("Ana") }),
    row({ tag: cell("P-1"), measure: cell("Heat"), reading: cell(9), passed: cell(true), who: cell("Ana") }),
  ];
  const s = score(M, want, got);
  assert.deepEqual([s.wrong, s.missed, s.invented, s.right, s.rowsPaired.length], [2, 0, 0, 10, 2]);
  // The count the older scorer gave is kept beside it, so nothing is flattered in silence.
  assert.deepEqual([s.strict.missed, s.strict.invented, s.strict.wrong], [10, 10, 0]);
});

test("scorer: a row that is really another row is never paired: other figures, two key fields apart, or two rows it could be", () => {
  const want = [{ tag: "P-1", measure: "Flow", reading: 2, passed: true, who: "Ana", place: null }];
  const other = score(M, key(want), [
    row({ tag: cell("P-1"), measure: cell("Heat"), reading: cell(77), passed: cell(true), who: cell("Ana") }),
  ]);
  assert.deepEqual([other.rowsPaired.length, other.missed, other.invented], [0, 5, 5]);
  const far = score(M, key(want), [
    row({ tag: cell("P-9"), measure: cell("Heat"), reading: cell(2), passed: cell(true), who: cell("Ana") }),
  ]);
  assert.equal(far.rowsPaired.length, 0);
  const twin = (m: string) =>
    row({ tag: cell("P-1"), measure: cell(m), reading: cell(2), passed: cell(true), who: cell("Ana") });
  assert.equal(score(M, key(want), [twin("A"), twin("B")]).rowsPaired.length, 0);
});

test("scorer: a printed dash kept beside no value is not stated; words kept where the key has none are still wrong", () => {
  const want = key([{ tag: "P-1", measure: "Flow", reading: null, passed: null, who: null, place: null }]);
  const s = score(M, want, [
    row({ tag: cell("P-1"), measure: cell("Flow"), reading: cell(null, "-"), who: cell(null, "ask us") }),
  ]);
  assert.deepEqual([s.right, s.wrong], [5, 1]);
});

test("a field marked verbatim stores its printed words, so one measure has one key however the model shortens it", async () => {
  const V = parseSchema({
    name: "v",
    row: "one",
    key: ["measure"],
    fields: [
      { name: "measure", type: "text", verbatim: true },
      { name: "n", type: "number" },
    ],
  });
  const rows = [{ page: 1, measure: cell("Flow", "Flow (bar)"), n: cell(2) }].map((r) => JSON.stringify(r)).join("\n");
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows }) });
  const r = await reader.read({ file: { name: "v.txt", bytes: Buffer.from("made-up") }, schema: V });
  assert.equal(r.rows[0].cells.measure.value, "Flow (bar)");
  reader.close();
  assert.throws(
    () => parseSchema({ name: "v", row: "r", key: ["n"], fields: [{ name: "n", type: "number", verbatim: true }] }),
    /verbatim/,
  );
});

test("a list value whose printed words are only part of another field's words is flagged for a person to check", async () => {
  const L = parseSchema({
    name: "l",
    row: "one",
    key: ["sku"],
    fields: [
      { name: "sku", type: "text" },
      { name: "what", type: "text" },
      { name: "kind", type: "enum", values: ["fastener"] },
    ],
  });
  const read = async (raw: string) => {
    const rows = JSON.stringify({
      page: 1,
      sku: cell("A"),
      what: cell("Hex bolt fastener M6"),
      kind: cell("fastener", raw),
    });
    const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows }) });
    const r = await reader.read({ file: { name: "l.txt", bytes: Buffer.from("made-up") }, schema: L });
    reader.close();
    return r.flags.filter((f) => f.includes("part of what"));
  };
  assert.equal((await read("bolt")).length, 1);
  assert.equal((await read("fastener")).length, 0);
});

test("a connection lost part way is said in plain words and tried again within the retries set; its cost is kept", async () => {
  const call = (sent: Sent[], retries: string, answers: Parameters<typeof fakeVendor>[1]) => {
    const before = process.env.READER_MAX_RETRIES;
    process.env.READER_MAX_RETRIES = retries;
    const done = anthropicModel({ fetch: fakeVendor(sent, answers), apiKey: "made-up" }).sandbox({
      instruction: "i",
      file: { name: "a.csv", sandboxName: "a.csv", bytes: Buffer.from("x") },
      extra: [],
      schema: M,
      pages: [],
      signal: new AbortController().signal,
      onStep: () => undefined,
    });
    return done.finally(() => {
      if (before === undefined) delete process.env.READER_MAX_RETRIES;
      else process.env.READER_MAX_RETRIES = before;
    });
  };
  const sent: Sent[] = [];
  const got = await call(sent, "1", [
    { dropAfterStart: 5000 },
    { text: "done", stop: "end_turn", inputTokens: 900, outputTokens: 30 },
  ]);
  assert.equal(sent.filter((s) => s.path === "/v1/messages").length, 2);
  assert.deepEqual([got.usage!.calls, got.usage!.inputTokens, got.usage!.complete], [2, 5900, false]);
  assert.match(got.notes![0], /connection to the model was lost.*tried again/);
  const none: Sent[] = [];
  await assert.rejects(
    call(none, "0", [{ dropAfterStart: 5000 }]),
    /the connection to the model was lost before it finished/,
  );
  assert.equal(none.filter((s) => s.path === "/v1/messages").length, 1);
});

test("recording the same file again keeps the earlier paid answer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rec-"));
  const inner = fakeModel({ rows: '{"page":1}' });
  const m = recordingModel(inner, dir);
  const ask = () =>
    m.sandbox({
      instruction: "",
      file: { name: "a", sandboxName: "a", bytes: Buffer.from("x") },
      extra: [],
      schema: M,
      pages: [],
      signal: new AbortController().signal,
      onStep: () => undefined,
    });
  await ask();
  await ask();
  assert.equal(readdirSync(join(dir, readdirSync(dir)[0])).length, 2);
});

test("the golden run re-scored by replay: labelled as already seen, with no call, only recorded documents, and both ways of counting", async () => {
  // The answers of the 2026-11-30 run as they were committed: later runs add to eval/recordings, and must not move this card.
  const replay = replayModel(join(ROOT, "eval", "recordings-2026-11-30"));
  const all = loadGolden(join(ROOT, "eval", "golden"));
  const cases = all.filter((c) => c.key.refused || replay.has(c.schema, readFileSync(c.file)));
  const reader = await openReader({ dataDir: tmp(), model: replay });
  const card = await runEval(reader, cases);
  reader.close();
  const text = scorecardMarkdown(card);
  assert.match(text, /Already seen/);
  assert.match(text, /no call was made/);
  assert.match(text, /Matched by the whole key only, the same reads count/);
  assert.equal(text, readFileSync(join(ROOT, "eval", "scorecards", "replay-already-seen.md"), "utf8"));
});
