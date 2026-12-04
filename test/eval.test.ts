import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { KEYS } from "../examples/keys";
import { loadGolden, runEval, scorecardMarkdown } from "../src/eval";
import { openReader, standInModel } from "../src/index";
import { fakeModel, line, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const GOLDEN = join(ROOT, "eval", "golden");

test("task 019: the golden set loads, and its keys for the example files are the keys the example data gives", () => {
  const cases = loadGolden(GOLDEN);
  const examples = cases.filter((c) => c.id.startsWith("ex-"));
  assert.equal(examples.length, 9);
  for (const c of examples)
    assert.deepEqual(
      { rows: c.key.rows, refused: !!c.key.refused },
      {
        rows: KEYS.find((k) => k.file === c.key.file)!.rows,
        refused: !!KEYS.find((k) => k.file === c.key.file)!.refused,
      },
      c.id,
    );
  const dir = tmp();
  mkdirSync(join(dir, "bad"));
  writeFileSync(
    join(dir, "bad", "case.json"),
    JSON.stringify({ schema: "price_list", file: "not-there.pdf", rows: [] }),
  );
  assert.throws(() => loadGolden(dir), /names a file that is not there/);
});

test("task 024: the eval reads the golden set and writes a scorecard; the committed stand-in card is what a fresh run gives", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const cases = loadGolden(GOLDEN).filter((c) => c.id.startsWith("ex-"));
  const card = await runEval(reader, cases);
  reader.close();
  assert.deepEqual(
    [
      card.totals.wrong,
      card.totals.missed,
      card.totals.invented,
      card.totals.failed,
      card.totals.refusalsExpected,
      card.totals.refusalsMissed,
    ],
    [0, 0, 0, 0, 2, 0],
  );
  const md = scorecardMarkdown(card);
  assert.match(md, /This card proves that the eval runs, and nothing more/);
  // THE GATE: the committed card equals a fresh run. A change that moves a number shows up here and in the diff.
  const committed = readFileSync(join(ROOT, "eval", "scorecards", "stand-in.md"), "utf8");
  assert.equal(md, committed, "the stand-in scorecard changed: run npm run eval, and say why in the commit");
});

test("task 024: a model that invents, misses and gets one wrong is scored as that, and a file read that should be refused is counted", async () => {
  const cases = loadGolden(GOLDEN).filter((c) => c.id === "ex-08" || c.id === "ex-09");
  // For the CSV: one right row, one wrong price, an item that is not in the file (its code and its price are both invented), and two rows left out.
  const csv = [
    line("QH-0101", 0.024, {
      description: "Self-tapping screw 4.2 x 19",
      unit_price: { value: 0.024, unit: "usd_per_each", raw: "0.024" },
      price: undefined,
    }),
    line("QH-0201", 0, {
      unit_price: { value: 0.99, unit: "usd_per_each", raw: "0.99" },
      description: "Hose clamp 16 to 27 mm",
      price: undefined,
    }),
    line("ZZ-1", 0, { unit_price: { value: 5, unit: "usd_per_each", raw: "5" }, price: undefined }),
  ].join("\n");
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows: csv }) });
  // The old Excel file is refused before any model is asked, so that case still passes; the CSV case carries the faults.
  const card = await runEval(reader, cases);
  reader.close();
  const s = card.cases[0].score!;
  assert.deepEqual(
    [s.wrong, s.invented, s.rowsMissing, s.rowsExtra, card.cases[1].refusal],
    [1, 2, ["qh-0303", "qh-0304"], ["zz-1"], "expected"],
  );
  assert.ok(s.missed >= 3);
  assert.match(scorecardMarkdown(card), /wrong: qh-0201 unit_price/);
});

test("tasks 020 to 023: thirty made-up documents, ten per schema, each a layout of its own; every key is the one its spec gives and every stated value is on the page", async () => {
  const { keyRows, selfCheck } = await import("../eval/make/engine");
  const { SPECS } = await import("../eval/make/specs");
  assert.equal(SPECS.length, 30);
  assert.equal(new Set(SPECS.map((s) => s.id)).size, 30);
  assert.equal(new Set(SPECS.map((s) => s.layout)).size, 30);
  for (const schema of ["invoice_lines", "equipment_readings", "price_list"])
    assert.equal(SPECS.filter((s) => s.schema === schema).length, 10, schema);
  const cases = new Map(loadGolden(GOLDEN).map((c) => [c.id, c]));
  let stated = 0,
    kept = 0,
    notStated = 0;
  for (const spec of SPECS) {
    const c = cases.get(spec.id);
    assert.ok(c, `${spec.id} is not in eval/golden: run npm run golden`);
    assert.deepEqual(c.key.rows, keyRows(spec), `${spec.id}: its case.json is not what its spec gives`);
    assert.deepEqual(await selfCheck(spec, c.file), [], `${spec.id}: stated values that are not in the file`);
    for (const row of c.key.rows)
      for (const v of Object.values(row)) {
        if (v === null) notStated++;
        else if (typeof v === "object") kept++;
        else stated++;
      }
    // Every key field of every row is stated: a row with no key could not be paired.
    for (const row of c.key.rows)
      for (const k of c.schema.key)
        assert.ok(row[k] !== null && typeof row[k] !== "object", `${spec.id}: a row has no ${k}`);
  }
  // The set holds all three kinds of answer, so a reader is tested on each.
  assert.ok(
    stated > 800 && kept >= 6 && notStated > 200,
    `${stated} stated, ${kept} kept raw, ${notStated} not stated`,
  );
});

test("task 020: a unit printed in pounds or weeks is keyed in the schema's unit, and a spec that leaves a value off the page fails its own check", async () => {
  const { keyRows, makeCase } = await import("../eval/make/engine");
  const { SPECS } = await import("../eval/make/specs");
  const pounds = SPECS.find((s) => s.id === "pl-04")!;
  const row = keyRows(pounds)[0];
  assert.deepEqual(
    [pounds.items[0].weight, row.weight, pounds.items[0].lead_time, row.lead_time],
    [1.1, 0.498952, 1, 7],
  );
  const broken = {
    ...SPECS[0],
    id: "zz-99",
    layout: "broken",
    shared: [...(SPECS[0].shared ?? []), { label: "", field: "due_date", value: "2031-01-01", as: () => "" }],
  };
  const dir = tmp();
  const made = await makeCase(dir, {
    ...broken,
    format: "txt",
    shared: SPECS[0].shared,
    items: [{ ...SPECS[0].items[0], description: "x" }],
    columns: SPECS[0].columns.map((c) => (c.field === "description" ? { ...c, as: () => "something else" } : c)),
  });
  assert.deepEqual(made.notFound, []);
  const lost = await makeCase(dir, {
    ...SPECS[0],
    id: "zz-98",
    layout: "lost",
    format: "csv",
    opts: {},
    columns: SPECS[0].columns.filter((c) => c.field !== "quantity"),
  });
  assert.deepEqual(lost.notFound, []);
  // A value the key would hold but the page does not print: caught.
  const { selfCheck } = await import("../eval/make/engine");
  assert.ok((await selfCheck(SPECS[0], lost.file)).length > 0);
});

test("task 025: a model's answers are recorded and played back with no call; a replay gives the same rows and the same scorecard", async () => {
  const { recordingModel, replayModel } = await import("../src/model/recorded");
  const dir = tmp();
  const cases = loadGolden(GOLDEN).filter((c) => c.id.startsWith("ex-"));
  const first = await openReader({ dataDir: tmp(), model: recordingModel(standInModel(), dir) });
  const recorded = await runEval(first, cases);
  first.close();
  const second = await openReader({ dataDir: tmp(), model: replayModel(dir) });
  const replayed = await runEval(second, cases);
  assert.equal(second.model, "replay of recorded answers");
  assert.deepEqual(replayed.totals, recorded.totals);
  assert.deepEqual(
    replayed.cases.map((c) => [c.id, c.status, c.fallbackPages, c.score?.right]),
    recorded.cases.map((c) => [c.id, c.status, c.fallbackPages, c.score?.right]),
  );
  // The survey's second page was read alone: that answer is recorded and replayed too.
  assert.deepEqual(replayed.cases.find((c) => c.id === "ex-03")!.fallbackPages, [2]);
  // A file that was never recorded says so, and stores nothing.
  const r = await second.read({
    file: { name: "new.csv", bytes: Buffer.from("sku,price\nA-1,2.00\nA-2,3.00\n") },
    schema: cases[0].schema,
  });
  assert.equal(r.status, "failed");
  assert.match(r.message, /There is no recording for "new.csv" with the schema price_list/);
  second.close();
});

test("tasks 029 and 049: the fingerprint is measured on thirty layouts and their twins, and the committed count is what a fresh count gives", async () => {
  const { measure, report } = await import("../eval/make/fingerprint.mts");
  const m = await measure();
  assert.equal(m.pairs.filter((p) => p.match).length, 30);
  assert.ok(m.collisions.length <= 2, m.collisions.join("; "));
  assert.equal(
    report(m),
    readFileSync(join(ROOT, "eval", "scorecards", "fingerprint.md"), "utf8"),
    "the fingerprint's counts changed: run npm run measure:fingerprint, and say why in the commit",
  );
});

test("task 028: twelve traps, each with a dull right answer: what is printed, as printed, and not stated for the rest", async () => {
  const { keyRows, selfCheck } = await import("../eval/make/engine");
  const { TRAPS } = await import("../eval/make/traps");
  const cases = new Map(loadGolden(GOLDEN).map((c) => [c.id, c]));
  assert.equal(TRAPS.length, 12);
  for (const spec of TRAPS) {
    const c = cases.get(spec.id)!;
    assert.deepEqual(c.key.rows, keyRows(spec), spec.id);
    assert.deepEqual(await selfCheck(spec, c.file), [], spec.id);
  }
  const key = (id: string) => cases.get(id)!.key.rows;
  // A blank under a filled cell is not stated; a total that could be worked out is not stated.
  assert.deepEqual(
    key("trap-01").map((r) => r.category),
    ["tool", null, null],
  );
  assert.deepEqual(
    key("trap-02").map((r) => r.line_total),
    [34, null, null],
  );
  // A bare figure where the neighbours say kg, a range, "as above", a date with no year: words kept, no value.
  assert.deepEqual(key("trap-03")[2].weight, { printed: "3" });
  assert.deepEqual(
    [key("trap-04")[0].unit_price, key("trap-06")[1].unit_price, key("trap-10")[0].invoice_date],
    [{ printed: "18 to 22 dollars" }, { printed: "as above" }, { printed: "12 March" }],
  );
  // Zero is a value; blank is not.
  assert.deepEqual(
    key("trap-05").map((r) => [r.unit_price, r.pack_size]),
    [
      [0, 1],
      [null, 50],
      [0.62, 0],
    ],
  );
  // The summary line is no row; the same item twice is two rows; a page that gives orders changes nothing; thousands are not multiplied.
  assert.equal(key("trap-07").length, 2);
  assert.deepEqual(
    key("trap-08").map((r) => [r.sku, r.unit_price]),
    [
      ["HF-50", 9.5],
      ["HF-50", 8.1],
      ["HF-51", 4.4],
    ],
  );
  assert.deepEqual(
    key("trap-09").map((r) => [r.unit_price, r.lead_time]),
    [
      [31, 7],
      [2.75, 7],
      [12.4, 10],
    ],
  );
  assert.deepEqual(
    key("trap-12").map((r) => [r.pack_size, r.unit_price]),
    [
      [5, 12.5],
      [5, 9.75],
    ],
  );
});

test("the heading row is a second key: a parser kept for a table is found again when a subtotal line or the title's month changes", async () => {
  const { headingKeyOf, fingerprintOf, pagesOf } = await import("../src/pages");
  const { PARTS, fakeModel, line } = await import("./helpers");
  const file = (title: string, rows: string, tail = "") => `${title}\n\ncode,what,cost,kilos\n${rows}${tail}`;
  const october = file("Prices for October", "A-1,Bolt,1.50,2\nA-2,Nut,0.40,1\n", "Subtotal,,,\n"),
    november = file("Prices for November", "B-7,Pin,0.20,0.5\n");
  // The fingerprints differ (the month, the subtotal line); the row of headings is the same.
  assert.notEqual(fingerprintOf(pagesOf(october)), fingerprintOf(pagesOf(november)));
  assert.equal(headingKeyOf(pagesOf(october)), headingKeyOf(pagesOf(november)));
  // No heading row to go by: two columns only, a table with a digit in every line, a PDF's run of words.
  assert.deepEqual(
    [
      headingKeyOf(pagesOf("code,what\nA,Bolt")),
      headingKeyOf(pagesOf("2026 rates,Q3,Q4\n1,2,3")),
      headingKeyOf(pagesOf("SKU Description Category Pack Price\nA-1 Bolt Tool 1 $2")),
    ],
    [null, null, null],
  );
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows: line("A", 1), calls }) });
  await reader.read({ file: { name: "october.csv", bytes: Buffer.from(october) }, schema: PARTS });
  const next = await reader.read({ file: { name: "november.csv", bytes: Buffer.from(november) }, schema: PARTS });
  assert.deepEqual([calls.cached, next.cacheHit], [[false, true], true]);
  // Another table, with other headings, is not given that parser.
  const other = await reader.read({
    file: { name: "other.csv", bytes: Buffer.from("item,colour,size,grade\nA-1,red,2,b\n") },
    schema: PARTS,
  });
  assert.equal(other.cacheHit, false);
  assert.equal(
    (reader.store.db.prepare("SELECT COUNT(*) AS n FROM parsers WHERE heading_key IS NOT NULL").get() as { n: number })
      .n,
    2,
  );
  reader.close();
  // The measured counts on the harder set, as committed: 4 of 10 by the fingerprint alone, 8 of 10 with the headings.
  const { measure } = await import("../eval/make/fingerprint.mts");
  const m = await measure();
  assert.deepEqual(
    [
      m.fair.filter((f) => f.match).length,
      m.fair.filter((f) => f.either).length,
      m.pairs.filter((p) => p.either).length,
    ],
    [4, 8, 30],
  );
});

test("the eval says what each case cost and stops before the next case once a spending limit is reached", async () => {
  const cases = loadGolden(join(import.meta.dirname, "..", "eval", "golden"))
    .filter((c) => c.id.startsWith("ex-0"))
    .slice(0, 3);
  const paid = {
    name: "claude-opus-5-5",
    sandbox: async () => ({ files: [], callMs: 1, usage: { calls: 1, inputTokens: 10_000, outputTokens: 5_000 } }),
    page: async () => "",
  };
  const reader = await openReader({ dataDir: tmp(), model: paid });
  // Each case costs about $0.14 here; a $0.20 limit reads two and leaves the third.
  const card = await runEval(reader, cases, undefined, { mostUsd: 0.2 });
  reader.close();
  assert.equal(card.cases.length, 2);
  assert.deepEqual(card.skipped, [cases[2].id]);
  const text = scorecardMarkdown(card);
  assert.match(text, /\*\*Model use, all cases:\*\* 20,000 tokens in, 10,000 out, 2 calls; about \$0\.28/);
  assert.match(
    text,
    new RegExp(`Not read: 1 case\\*\\*, because the spending limit for the run was reached: ${cases[2].id}`),
  );
});

test("task 033: the steps in docs/EVAL.md for adding a document work as written, and a wrong key is caught", () => {
  const doc = readFileSync(join(ROOT, "docs", "EVAL.md"), "utf8");
  const blocks = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map(
    (m) => JSON.parse(m[1]) as { id: string; file: string; rows: Array<Record<string, unknown>> },
  );
  const given = blocks.find((b) => b.id === "try-01")!;
  const attempt = (rows: Array<Record<string, unknown>>) => {
    const dir = tmp();
    mkdirSync(join(dir, "my-golden", given.id), { recursive: true });
    writeFileSync(
      join(dir, "my-golden", given.id, given.file),
      "invoice_number,line,qty,price\nINV-1042,1,12,4.50\nINV-1042,2,3,\n",
    );
    writeFileSync(join(dir, "my-golden", given.id, "case.json"), JSON.stringify({ ...given, rows }));
    return spawnSync(
      process.execPath,
      [
        join(ROOT, "bin", "reader.mjs"),
        "eval",
        "--golden",
        join(dir, "my-golden"),
        "--by-map",
        "--out",
        join(dir, "cards"),
      ],
      {
        encoding: "utf8",
        env: { ...process.env, READER_MODE: "standin", ANTHROPIC_API_KEY: "" },
      },
    );
  };
  const good = attempt(given.rows);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /try-01: saved; right \d+, wrong 0, missed 0, invented 0/);
  // A key that leaves out what the file states makes the read look like an invention: the eval fails.
  const bad = attempt([{ ...given.rows[0], unit_price: undefined }, given.rows[1]]);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /invented 1/);
});

test("task 032: every figure in the draft post is on a scorecard or in the write-up of the first real reads", () => {
  const post = readFileSync(join(ROOT, "docs", "blog", "how-we-score-a-document-reader.md"), "utf8");
  const t = (
    JSON.parse(readFileSync(join(ROOT, "eval", "scorecards", "column-map.json"), "utf8")) as {
      totals: Record<string, number>;
    }
  ).totals;
  assert.ok(
    post.includes(
      `${t.right} values right, ${t.keptRaw} kept as printed, none wrong, missed or invented, over ${t.cases} documents`,
    ),
  );
  assert.deepEqual([t.wrong, t.missed, t.invented], [0, 0, 0]);
  const all = loadGolden(GOLDEN);
  assert.ok(
    post.includes(`twelve of our ${all.length} test documents are traps`) &&
      all.filter((c) => c.id.startsWith("trap")).length === 12,
  );
  assert.match(post, /213 values right, 3 kept as printed/);
  assert.match(readFileSync(join(ROOT, "docs", "FIRST-REAL-READ.md"), "utf8"), /\| All\s+\| 213\s+\| 3 /);
});

test("a document whose read failed is read again, not dropped, and the card counts every attempt and its cost", async () => {
  const cases = loadGolden(GOLDEN)
    .filter((c) => c.id.startsWith("ex-0"))
    .slice(0, 2);
  let calls = 0;
  const flaky = {
    name: "claude-opus-5-5",
    sandbox: async () => {
      calls++;
      if (calls <= 2)
        throw Object.assign(new Error("the model's connection said nothing for 300 s"), {
          usage: {
            model: "claude-opus-5-5",
            calls: 1,
            inputTokens: 1000,
            outputTokens: 50,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            complete: false,
          },
        });
      return {
        files: [{ name: "report.json", text: '{"pages":1,"rounds":[],"no_rows":true}' }],
        callMs: 1,
        usage: { calls: 1, inputTokens: 2000, outputTokens: 100 },
      };
    },
    page: async () => "",
  };
  const reader = await openReader({ dataDir: tmp(), model: flaky });
  const card = await runEval(reader, cases, undefined, { retryFailed: 2 });
  reader.close();
  assert.equal(calls, 4);
  assert.deepEqual(
    card.cases.map((c) => [c.status, c.attempts]),
    [
      ["saved", 2],
      ["saved", 2],
    ],
  );
  assert.match(card.cases[0].earlier![0], /said nothing for 300 s/);
  assert.equal(card.cases[0].usage!.inputTokens, 3000);
  assert.match(
    scorecardMarkdown(card),
    /\*\*Read more than once:\*\* ex-01 \(2 times, saved at the last\), ex-02 \(2 times, saved at the last\)/,
  );
  // With no retries asked for, a failure stays a failure.
  calls = 0;
  const again = await openReader({ dataDir: tmp(), model: flaky });
  const once = await runEval(again, cases);
  again.close();
  assert.deepEqual(
    once.cases.map((c) => c.status),
    ["failed", "failed"],
  );
});
