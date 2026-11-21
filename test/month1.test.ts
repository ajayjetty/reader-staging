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
  assert.deepEqual([plan.pages, plan.parserKept, plan.uploads.map((u) => u.name)], [2, false, ["1-price-list-brindlewick.pdf", "1-price-list-brindlewick.pdf.txt"]]);
  for (const f of schema.fields) assert.ok(plan.instruction.includes(`"${f.name}"`), f.name);
  assert.deepEqual([calls.sandbox, reader.runs().length, reader.rows(schema).length], [0, 0, 0]);
  assert.equal((reader.store.db.prepare("SELECT COUNT(*) AS n FROM documents").get() as { n: number }).n, 0);
  await assert.rejects(reader.plan({ file: join(FILES, "5-scanned-price-list.pdf"), schema }), /no text layer/);
  // After a real read of the layout, the plan says a parser is kept and would be sent.
  await reader.read({ file: { name: "a.txt", bytes: Buffer.from("Parts\nsku price\nA 1.00\n") }, schema: PARTS });
  const next = await reader.plan({ file: { name: "b.txt", bytes: Buffer.from("Parts\nsku price\nB 2.00\n") }, schema: PARTS });
  assert.deepEqual([next.parserKept, next.uploads.at(-1)!.name], [true, "cached_parser.py"]);
  reader.close();
});

test("tasks 002 and 003: what the model said it used is on the run, with an estimate that is called one", async () => {
  const model = fakeModel({ rows: [line("A", 1), line("B", 2).replace('"page":1', '"page":2')].join("\n"), page: () => line("C", 3),
    report: { pages: 2, flagged_pages: [2], rounds: [{ round: 1, started_at: 1, ended_at: 2, unparsed_lines: 0, pages_with_zero_rows: [2], extracted_rows: 2, failures: 1 }] } });
  const reader = await openReader({ dataDir: tmp(), model: { name: "claude-opus-5-5",
    sandbox: async (a) => ({ ...(await model.sandbox(a)), usage: { inputTokens: 100_000, outputTokens: 20_000, cacheReadTokens: 50_000 } }),
    page: async (a) => ({ text: (await model.page(a)) as string, usage: { inputTokens: 2_000, outputTokens: 500 } }) } });
  const r = await reader.read({ file: { name: "two.txt", bytes: Buffer.from("page one has some words on it\n\n-- 1 of 2 --\n\npage two has some words on it\n\n-- 2 of 2 --") }, schema: PARTS });
  assert.deepEqual(r.usage, { model: "claude-opus-5-5", calls: 2, inputTokens: 102_000, outputTokens: 20_500, cacheReadTokens: 50_000, cacheWriteTokens: 0, complete: true });
  // 102,000 in at $4, 20,500 out at $20, 50,000 cached at $0.20, per million.
  assert.equal(estimateUsd(r.usage), 0.828);
  assert.match(r.cost, /about \$0\.8280 \(an estimate at the prices listed on \d{4}-\d{2}-\d{2}; the vendor's bill is the truth\)/);
  const [run] = reader.runs();
  assert.deepEqual([run.est_cost_usd, (run.usage as { calls: number }).calls], [0.828, 2]);
  reader.close();
  // No price on file: no estimate, never a made-up one. A call ended early says the figure is short. The stand-in used nothing.
  assert.equal(estimateUsd({ ...noUsage("some-other-model"), calls: 1, inputTokens: 5 }), null);
  assert.match(costSaid({ ...noUsage("some-other-model"), calls: 1 }), /no price on file for some-other-model, so no estimate/);
  assert.match(costSaid(addUsage(noUsage("claude-opus-5-5"), { complete: false })), /so this is short/);
  assert.equal(costSaid(noUsage("stand-in")), "no model call was made");
  assert.ok(PRICES_SOURCE.startsWith("https://") && Object.keys(PRICES).length >= 3);
});

test("tasks 004 and 005: one run in plain words, and a dated record that holds no value from the file", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({ file: join(FILES, "3-price-survey.pdf"), schema, sourceKind: "survey" });
  const [run] = reader.runs(1, r.runId!);
  const said = runDetail(run).join("\n");
  for (const part of ["3-price-survey.pdf", "Status: saved", "Pages: 2", "Pages read one at a time: 2", "Rows: 6 read, 4 kept", "Model use: no model call was made", "Flags (1):"]) assert.ok(said.includes(part), part);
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
