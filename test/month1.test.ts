import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { addUsage, costSaid, estimateUsd, noUsage, PRICES, PRICES_SOURCE } from "../src/model/prices";
import { runDetail, writeRunLog } from "../src/runlog";
import { loadSchema } from "../src/schema";
import { fakeModel, FILES, line, PARTS, tmp } from "./helpers";

const schema = loadSchema("price_list");

test("task 001: a dry run shows what would be sent, makes no model call and stores nothing", async () => {
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows: line("A", 1), calls }) });
  const plan = await reader.plan({ file: join(FILES, "1-price-list-brindlewick.pdf"), schema });
  assert.deepEqual(
    [plan.pages, plan.parserKept, plan.uploads.map((u) => u.name)],
    [2, false, ["1-price-list-brindlewick.pdf", "1-price-list-brindlewick.pdf.txt"]],
  );
  for (const f of schema.fields) assert.ok(plan.instruction.includes(`"${f.name}"`), f.name);
  assert.deepEqual([calls.sandbox, reader.runs().length, reader.rows(schema).length], [0, 0, 0]);
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM documents").get() as { n: number }).n, 0);
  await assert.rejects(reader.plan({ file: join(FILES, "5-scanned-price-list.pdf"), schema }), /no text layer/);
  // After a real read of the layout, the plan says a parser is kept and would be sent.
  await reader.read({ file: { name: "a.txt", bytes: Buffer.from("Parts\nsku price\nA 1.00\n") }, schema: PARTS });
  const next = await reader.plan({
    file: { name: "b.txt", bytes: Buffer.from("Parts\nsku price\nB 2.00\n") },
    schema: PARTS,
  });
  assert.deepEqual([next.parserKept, next.uploads.at(-1)!.name], [true, "cached_parser.py"]);
  reader.close();
});

test("tasks 002 and 003: what the model said it used is on the run, with an estimate that is called one", async () => {
  const model = fakeModel({
    rows: [line("A", 1), line("B", 2).replace('"page":1', '"page":2')].join("\n"),
    page: () => line("C", 3),
    report: {
      pages: 2,
      flagged_pages: [2],
      rounds: [
        {
          round: 1,
          started_at: 1,
          ended_at: 2,
          unparsed_lines: 0,
          pages_with_zero_rows: [2],
          extracted_rows: 2,
          failures: 1,
        },
      ],
    },
  });
  const reader = await openReader({
    dataDir: tmp(),
    model: {
      name: "claude-opus-5-5",
      sandbox: async (a) => ({
        ...(await model.sandbox(a)),
        usage: { inputTokens: 100_000, outputTokens: 20_000, cacheReadTokens: 50_000 },
      }),
      page: async (a) => ({ text: (await model.page(a)) as string, usage: { inputTokens: 2_000, outputTokens: 500 } }),
    },
  });
  const r = await reader.read({
    file: {
      name: "two.txt",
      bytes: Buffer.from(
        "page one has some words on it\n\n-- 1 of 2 --\n\npage two has some words on it\n\n-- 2 of 2 --",
      ),
    },
    schema: PARTS,
  });
  assert.deepEqual(r.usage, {
    model: "claude-opus-5-5",
    calls: 2,
    inputTokens: 102_000,
    outputTokens: 20_500,
    cacheReadTokens: 50_000,
    cacheWriteTokens: 0,
    complete: true,
  });
  // 102,000 in at $4, 20,500 out at $20, 50,000 cached at $0.20, per million.
  assert.equal(estimateUsd(r.usage), 0.828);
  assert.match(
    r.cost,
    /about \$0\.8280 \(an estimate at the prices listed on \d{4}-\d{2}-\d{2}; the vendor's bill is the truth\)/,
  );
  const [run] = reader.runs();
  assert.deepEqual([run.est_cost_usd, (run.usage as { calls: number }).calls], [0.828, 2]);
  reader.close();
  // No price on file: no estimate, never a made-up one. A call ended early says the figure is short. The stand-in used nothing.
  assert.equal(estimateUsd({ ...noUsage("some-other-model"), calls: 1, inputTokens: 5 }), null);
  assert.match(
    costSaid({ ...noUsage("some-other-model"), calls: 1 }),
    /no price on file for some-other-model, so no estimate/,
  );
  assert.match(costSaid(addUsage(noUsage("claude-opus-5-5"), { complete: false })), /so this is short/);
  assert.equal(costSaid(noUsage("stand-in")), "no model call was made");
  assert.ok(PRICES_SOURCE.startsWith("https://") && Object.keys(PRICES).length >= 3);
});

test("tasks 004 and 005: one run in plain words, and a dated record that holds no value from the file", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({ file: join(FILES, "3-price-survey.pdf"), schema, sourceKind: "survey" });
  const [run] = reader.runs(1, r.runId!);
  const said = runDetail(run).join("\n");
  for (const part of [
    "3-price-survey.pdf",
    "Status: saved",
    "Pages: 2",
    "Pages read one at a time: 2",
    "Rows: 6 read, 4 kept",
    "Model use: no model call was made",
    "Flags (1):",
  ])
    assert.ok(said.includes(part), part);
  const dir = tmp();
  const path = writeRunLog(dir, run, "Read with the stand-in model.");
  assert.deepEqual(readdirSync(dir).length, 1);
  assert.match(path, /\d{4}-\d{2}-\d{2}-run-1-3-price-survey\.pdf\.md$/);
  const log = readFileSync(path, "utf8");
  assert.ok(log.startsWith("# Run 1: 3-price-survey.pdf") && log.includes("Read with the stand-in model."));
  // Nothing read from the file is in the record: no item code, no price, no supplier.
  for (const secret of ["BW-1003", "0.42", "0.39", "Pellham", "Hex bolt"]) assert.ok(!log.includes(secret), secret);
  assert.equal(reader.runs(1, 999).length, 0);
  reader.close();
});

test("task 006: the spending cap stops further calls once a read's estimate reaches it, and will not start a read it cannot price", async () => {
  const { capUsd, overCap, startable } = await import("../src/model/prices");
  const before = process.env.READER_MAX_USD_PER_READ;
  try {
    delete process.env.READER_MAX_USD_PER_READ;
    assert.equal(capUsd(), null);
    process.env.READER_MAX_USD_PER_READ = "0.50";
    assert.equal(capUsd(), 0.5);
    const pages: number[] = [];
    const inner = fakeModel({
      rows: line("A", 1),
      page: () => line("Z", 9),
      report: {
        pages: 4,
        flagged_pages: [2, 3, 4],
        rounds: [
          {
            round: 1,
            started_at: 1,
            ended_at: 2,
            unparsed_lines: 0,
            pages_with_zero_rows: [2, 3, 4],
            extracted_rows: 1,
            failures: 3,
          },
        ],
      },
    });
    const text = [1, 2, 3, 4].map((n) => `page ${n} has some words on it\n\n-- ${n} of 4 --\n`).join("\n");
    const priced = (name: string) => ({
      name,
      sandbox: async (a: Parameters<typeof inner.sandbox>[0]) => ({
        ...(await inner.sandbox(a)),
        usage: { inputTokens: 100_000, outputTokens: 2_000 },
      }),
      page: async (a: Parameters<typeof inner.page>[0]) => {
        pages.push(a.pageNo);
        return { text: (await inner.page(a)) as string, usage: { inputTokens: 10_000, outputTokens: 2_000 } };
      },
    });
    // $0.44 after the parser call; page 2 takes it to $0.52, over the cap, so pages 3 and 4 are not sent.
    const reader = await openReader({ dataDir: tmp(), model: priced("claude-opus-5-5") });
    const r = await reader.read({ file: { name: "four.txt", bytes: Buffer.from(text) }, schema: PARTS });
    assert.deepEqual([r.status, pages, r.fallbackPages], ["saved", [2], [2, 3, 4]]);
    assert.equal(r.flags.filter((f) => f.includes("spending cap of $0.5")).length, 2);
    assert.ok(overCap(r.usage, 0.5) && !overCap(r.usage, 5) && !overCap(r.usage, null));
    reader.close();
    // A model with no price on file: the cap could not be kept, so the read is not started.
    const unpriced = await openReader({ dataDir: tmp(), model: priced("some-other-model") });
    const no = await unpriced.read({ file: { name: "four.txt", bytes: Buffer.from(text) }, schema: PARTS });
    assert.deepEqual([no.status, pages.length], ["failed", 1]);
    assert.match(no.message, /a spending cap is set .* but no price is on file for some-other-model/);
    assert.equal(startable("claude-opus-5-5", 0.5), null);
    unpriced.close();
  } finally {
    if (before === undefined) delete process.env.READER_MAX_USD_PER_READ;
    else process.env.READER_MAX_USD_PER_READ = before;
  }
});

test("task 015: each kind of model error is said in one plain sentence, with whether trying again can help", async () => {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { explainModelError, maxRetries } = await import("../src/model/errors");
  const api = (status: number) =>
    Anthropic.APIError.generate(status, { error: { message: "raw vendor words" } }, "raw vendor words", new Headers());
  const cases: Array<[unknown, RegExp, boolean]> = [
    [api(401), /did not accept the key/, false],
    [api(403), /not allowed to do this/, false],
    [api(404), /does not know that model/, false],
    [api(429), /rate limit was reached/, true],
    [api(400), /badly formed/, false],
    [api(413), /too large/, false],
    [api(529), /fault of its own \(529\)/, true],
    [api(500), /fault of its own \(500\)/, true],
    [new Anthropic.APIConnectionTimeoutError(), /did not answer in time/, true],
    [new Anthropic.APIConnectionError({ message: "x" }), /could not be reached/, true],
    [new Anthropic.APIUserAbortError(), /was stopped/, true],
    [new Error("something else"), /something else/, false],
  ];
  for (const [e, said, again] of cases) {
    const x = explainModelError(e);
    assert.match(x.said, said);
    assert.equal(x.tryAgain, again, x.said);
  }
  assert.equal(maxRetries(), 2);
});

test("task 007: the doctor says what it checked, what failed, and what it cannot know without a read", async () => {
  const { doctor } = await import("../src/doctor");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const keep = {
    key: process.env.ANTHROPIC_API_KEY,
    mode: process.env.READER_MODE,
    token: process.env.ANTHROPIC_AUTH_TOKEN,
  };
  const by = (checks: Awaited<ReturnType<typeof doctor>>) => Object.fromEntries(checks.map((c) => [c.name, c]));
  try {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_AUTH_TOKEN;
    delete process.env.READER_MODE;
    const none = by(await doctor({ dataDir: tmp() }));
    assert.deepEqual(
      [none.Node.ok, none["Data folder"].ok, none.Key.ok, "Vendor and model" in none],
      [true, true, null, false],
    );
    assert.match(none.Mode.said, /stand-in model reads; nothing leaves this machine/);
    process.env.ANTHROPIC_API_KEY = "test-value-not-a-key";
    const good = by(await doctor({ dataDir: tmp(), vendor: { model: async () => ({}), files: async () => ({}) } }));
    assert.deepEqual(
      [good.Key.ok, good["Vendor and model"].ok, good["Files service"].ok, good["Code execution"].ok],
      [true, true, true, null],
    );
    assert.ok(!JSON.stringify(good).includes("test-value-not-a-key"));
    const bad = by(
      await doctor({
        dataDir: tmp(),
        vendor: {
          model: async () => {
            throw Anthropic.APIError.generate(401, {}, "no", new Headers());
          },
          files: async () => {
            throw Anthropic.APIError.generate(403, {}, "no", new Headers());
          },
        },
      }),
    );
    assert.deepEqual([bad["Vendor and model"].ok, bad["Files service"].ok], [false, false]);
    assert.match(bad["Vendor and model"].said, /did not accept the key/);
  } finally {
    for (const [k, v] of [
      ["ANTHROPIC_API_KEY", keep.key],
      ["READER_MODE", keep.mode],
      ["ANTHROPIC_AUTH_TOKEN", keep.token],
    ] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
