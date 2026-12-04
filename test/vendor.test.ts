/**
 * THE MODEL FILE, DRIVEN FOR REAL OVER A PRETEND NETWORK (see fakeVendor.ts). No key, no call out. These show what Reader
 * sends to the vendor and what it does with each kind of answer. They do not show that the real model reads a file.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { anthropicModel, PAGE_TOKENS_MOST } from "../src/model/anthropic";
import { affordableOutput } from "../src/model/prices";
import { loadGolden, runEval } from "../src/eval";
import { replayModel } from "../src/model/recorded";
import { loadSchema } from "../src/schema";
import { fakeVendor, type Answer, type Sent } from "./fakeVendor";
import { PARTS, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");

/** Settings for the length of one test, put back after it. */
async function withEnv<T>(set: Record<string, string>, run: () => Promise<T>): Promise<T> {
  const before = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  Object.assign(process.env, set);
  // In real use an open connection keeps the process alive while a timer waits. Here nothing is open, so this does.
  const keepAlive = setInterval(() => undefined, 50);
  try {
    return await run();
  } finally {
    clearInterval(keepAlive);
    for (const [k, v] of Object.entries(before))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
}
const model = (sent: Sent[], answers: Answer[], opts?: { deleteFails?: boolean }) =>
  anthropicModel({ fetch: fakeVendor(sent, answers, opts), apiKey: "made-up-not-a-key" });
const page = (m: ReturnType<typeof anthropicModel>) =>
  m.page({
    instruction: "made-up instruction for one page",
    schema: PARTS,
    fileName: "list.pdf",
    pageNo: 2,
    text: "made-up page",
    signal: new AbortController().signal,
  });
const sandbox = (m: ReturnType<typeof anthropicModel>) =>
  m.sandbox({
    instruction: "made-up instruction",
    file: { name: "list.csv", sandboxName: "list.csv", bytes: Buffer.from("code,cost\nA-1,1\n") },
    extra: [{ name: "parser.py", text: "print('made up')" }],
    schema: PARTS,
    pages: [],
    signal: new AbortController().signal,
    onStep: () => undefined,
  });

test("one page: what is sent is the instruction alone, to the chosen model, with the page's size limit; a whole answer comes back with what it used", async () => {
  const sent: Sent[] = [];
  const got = await withEnv({ READER_MODEL: "made-up-model-id" }, () =>
    page(model(sent, [{ text: '{"cells":{}}\n', stop: "end_turn", inputTokens: 120, outputTokens: 45 }])),
  );
  assert.deepEqual(got, {
    text: '{"cells":{}}\n',
    usage: { calls: 1, inputTokens: 120, outputTokens: 45, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  // One call, and nothing in it but what the caller gave: no file, no tool, no key in the body.
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].method, sent[0].path], ["POST", "/v1/messages"]);
  const body = sent[0].body!;
  assert.deepEqual(
    [body.model, body.max_tokens, body.stream, body.tools],
    ["made-up-model-id", PAGE_TOKENS_MOST, true, undefined],
  );
  assert.deepEqual(body.messages, [{ role: "user", content: "made-up instruction for one page" }]);
  assert.ok(!JSON.stringify(body).includes("made-up-not-a-key"));
});

test("one page: a refusal is reported as a refusal, and an answer cut off at the size limit is not used at all", async () => {
  await assert.rejects(
    page(model([], [{ text: "", stop: "refusal" }])),
    /^ModelError: the model declined to read this file$/,
  );
  // The cut-off answer holds two whole lines. They would pass for the whole page, so none of it is taken.
  await assert.rejects(
    page(model([], [{ text: '{"cells":{"sku":"A-1"}}\n{"cells":{"sku":"A-2"}}\n', stop: "max_tokens" }])),
    /the model's message was cut off at the most it may write at once \(32,000 tokens\), so none of it was used/,
  );
});

test("the parser call: the file and the kept parser are uploaded, then the call; every copy is asked to be deleted when it ends", async () => {
  const sent: Sent[] = [];
  const got = await sandbox(model(sent, [{ text: "done", stop: "end_turn", inputTokens: 900, outputTokens: 300 }]));
  // The model wrote no file in this made-up answer: nothing is handed back, and nothing is made up in its place.
  assert.deepEqual([got.files, got.notes, got.capped], [[], [], undefined]);
  assert.deepEqual(got.usage, {
    model: got.usage!.model,
    calls: 1,
    inputTokens: 900,
    outputTokens: 300,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    complete: true,
  });
  assert.deepEqual(
    sent.map((s) => `${s.method} ${s.path}`),
    [
      "POST /v1/files",
      "POST /v1/files",
      "POST /v1/messages",
      "DELETE /v1/files/file_made_up_1",
      "DELETE /v1/files/file_made_up_2",
    ],
  );
  // The call names both uploaded copies as files for the sandbox, after the instruction, and offers the code tool only.
  const body = sent[2].body!;
  const content = (body.messages as Array<{ content: Array<Record<string, unknown>> }>)[0].content;
  assert.deepEqual(content, [
    { type: "text", text: "made-up instruction" },
    { type: "container_upload", file_id: "file_made_up_1" },
    { type: "container_upload", file_id: "file_made_up_2" },
  ]);
  assert.deepEqual(
    (body.tools as Array<{ name: string }>).map((t) => t.name),
    ["code_execution"],
  );
});

test("the parser call: a copy the vendor will not delete is said on the read, and the read goes on", async () => {
  const sent: Sent[] = [];
  const got = await withEnv({ READER_MAX_RETRIES: "0" }, () =>
    sandbox(model(sent, [{ text: "done", stop: "end_turn" }], { deleteFails: true })),
  );
  assert.equal(got.notes!.length, 2);
  assert.match(got.notes![0], /a copy of the file sent to the model vendor \(file_made_up_1\) could not be deleted/);
  assert.match(got.notes![0], /uploaded with a request to expire a day after it was sent/);
});

test("the parser call: a stream that says nothing is given up at the set time, with a sentence that says so, and the copies are still deleted", async () => {
  const sent: Sent[] = [];
  const t0 = Date.now();
  await withEnv({ READER_STUCK_MS: "300" }, () =>
    assert.rejects(sandbox(model(sent, ["silent"])), (e: Error) => {
      assert.match(
        e.message,
        /the model's connection said nothing for 0 s and the call was given up as stuck, at the stage .*\(READER_STUCK_MS/,
      );
      return true;
    }),
  );
  // Given up near the set time, not after the client's own long timeout.
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
  assert.deepEqual(
    sent.map((s) => s.method),
    ["POST", "POST", "POST", "DELETE", "DELETE"],
  );
});

test("a read whose connection is lost ends marked failed, with its reason and what it had used", async () => {
  const reader = await openReader({
    dataDir: tmp(),
    model: model([], [{ dropAfterStart: 12_345 }]),
  });
  const r = await withEnv({ READER_MAX_RETRIES: "0" }, () =>
    reader.read({ file: { name: "list.csv", bytes: Buffer.from("code,cost\nA-1,1\n") }, schema: PARTS }),
  );
  assert.equal(r.status, "failed");
  assert.match(r.message, /was not read: .*Nothing of it was stored/);
  assert.deepEqual([r.usage.calls, r.usage.inputTokens, r.usage.complete], [1, 12_345, false]);
  const [run] = reader.runs();
  assert.equal(run.status, "failed");
  assert.ok(run.failed_why && run.finished_at);
  assert.deepEqual([(run.usage as { inputTokens: number }).inputTokens, reader.rows(PARTS).length], [12_345, 0]);
  reader.close();
});

/** A process that starts a read whose model never answers. */
const stuckRead = (dir: string, keepAlive: boolean) => `
import { openReader } from ${JSON.stringify(join(ROOT, "src/index.ts"))};
import { guardRuns } from ${JSON.stringify(join(ROOT, "src/stopGuard.ts"))};
import { PARTS } from ${JSON.stringify(join(ROOT, "test/helpers.ts"))};
const reader = await openReader({ dataDir: ${JSON.stringify(dir)}, model: {
  name: "never answers",
  sandbox: () => { console.log("reading"); return new Promise(() => {}); },
  page: () => new Promise(() => {}),
}});
guardRuns(() => reader.store, () => false);
${keepAlive ? "setInterval(() => {}, 1000);" : ""}
reader.read({ file: { name: "a.csv", bytes: Buffer.from("code,cost\\nA-1,1\\n") }, schema: PARTS });
`;
function start(dir: string, keepAlive: boolean) {
  return spawn(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      stuckRead(dir, keepAlive),
    ],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}
const lastRun = (dir: string) => {
  const db = new DatabaseSync(join(dir, "reader.db"), { readOnly: true });
  const r = db.prepare("SELECT status, failed_why, finished_at FROM runs ORDER BY id DESC LIMIT 1").get() as {
    status: string;
    failed_why: string | null;
    finished_at: string | null;
  };
  db.close();
  return r;
};
const ended = (c: ReturnType<typeof start>) => new Promise<number | null>((ok) => c.once("exit", (code) => ok(code)));
const reading = (c: ReturnType<typeof start>) =>
  new Promise<void>((ok) => c.stdout.on("data", (b: Buffer) => b.includes("reading") && ok()));

test("a process told to stop mid-read marks the run failed and exits failing; so does one left with nothing to wait for", async () => {
  const dir = tmp();
  const c = start(dir, true);
  const code = ended(c);
  await reading(c);
  c.kill("SIGTERM");
  assert.equal(await code, 143);
  const r = lastRun(dir);
  assert.equal(r.status, "failed");
  assert.match(r.failed_why ?? "", /told to stop \(SIGTERM\)/);
  assert.ok(r.finished_at);
  const dir2 = tmp();
  const quiet = start(dir2, false);
  assert.equal(await ended(quiet), 1);
  assert.match(lastRun(dir2).failed_why ?? "", /nothing left to wait for/);
});

test("a process killed outright: the next open of the store marks its run failed and says the usage was not recorded", async () => {
  const dir = tmp();
  const c = start(dir, true);
  const code = ended(c);
  await reading(c);
  c.kill("SIGKILL");
  await code;
  assert.equal(lastRun(dir).status, "running");
  const reader = await openReader({ dataDir: dir, model: standInModel() });
  const [run] = reader.runs();
  assert.equal(run.status, "failed");
  assert.match(String(run.failed_why), /ended before it finished; what the model used in this run was not recorded/);
  reader.close();
});

test("tasks 008, 009 and 010: the real model's recorded answers for two made-up price lists replay to the right rows, with no call", async () => {
  const files = join(ROOT, "examples", "files");
  const reader = await openReader({ dataDir: tmp(), model: replayModel(join(ROOT, "eval", "recordings-first")) });
  const schema = loadSchema("price_list");
  const first = await reader.read({ file: join(files, "1-price-list-brindlewick.pdf"), schema });
  const second = await reader.read({ file: join(files, "4-price-list-brindlewick-november.pdf"), schema });
  assert.deepEqual([first.status, first.stored, second.status, second.stored], ["saved", 11, "saved", 8]);
  assert.deepEqual([first.usage.inputTokens, first.usage.outputTokens], [43_738, 6_798]);
  assert.deepEqual([second.usage.inputTokens, second.usage.outputTokens], [48_251, 2_952]);
  assert.ok(second.cacheHit, "the second file of the layout used the kept parser");
  const moved = second.conflicts.find((c) => c.rowKey === "bw-1001" && c.field === "unit_price");
  assert.deepEqual([moved?.shown.value, moved?.other.value], [0.19, 0.18]);
  reader.close();
});

test("a model call left pending with nothing holding the process open ends failed, with its reason, stage and usage", async () => {
  const dir = tmp();
  const script = `
import { readFileSync } from "node:fs";
import { openReader } from ${JSON.stringify(join(ROOT, "src/index.ts"))};
import { anthropicModel } from ${JSON.stringify(join(ROOT, "src/model/anthropic.ts"))};
import { guardRuns } from ${JSON.stringify(join(ROOT, "src/stopGuard.ts"))};
import { loadSchema } from ${JSON.stringify(join(ROOT, "src/schema.ts"))};
import { fakeVendor } from ${JSON.stringify(join(ROOT, "test/fakeVendor.ts"))};
process.env.READER_STUCK_MS = "300";
const reader = await openReader({ dataDir: ${JSON.stringify(dir)}, model: anthropicModel({ fetch: fakeVendor([], [{ neverEnds: 7777 }]), apiKey: "made-up-not-a-key" }) });
let done = false;
guardRuns(() => reader.store, () => done);
const r = await reader.read({ file: ${JSON.stringify(join(ROOT, "examples/files/2-stock-export-quorrin.xlsx"))}, schema: loadSchema("price_list") });
done = true;
console.log(JSON.stringify({ status: r.status, in: r.usage.inputTokens }));
reader.close();
`;
  const c = spawn(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", "--import", "tsx", "--input-type=module", "-e", script],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] },
  );
  let out = "";
  c.stdout.on("data", (b: Buffer) => (out += b));
  assert.equal(await new Promise((ok) => c.once("exit", ok)), 0);
  assert.deepEqual(JSON.parse(out.trim().split("\n").pop()!), { status: "failed", in: 7777 });
  const r = lastRun(dir);
  assert.equal(r.status, "failed");
  assert.match(r.failed_why ?? "", /said nothing for 0 s and the call was given up as stuck/);
  assert.match(
    r.failed_why ?? "",
    /at the stage "waiting for the model", after 1 stream event, the last message_start/,
  );
});

test("a sandbox loop that would pass the cap is ended before the step that passes it, and what it used stays inside the cap", async () => {
  const sent: Sent[] = [];
  const answer = { steps: 12, resultChars: 9_000, inputTokens: 4_000, finalInput: 300_000, finalOutput: 30_000 };
  let usage: { inputTokens: number; outputTokens: number; complete: boolean } | undefined;
  await withEnv({ READER_MAX_USD_PER_READ: "0.10", READER_MAX_RETRIES: "0" }, () =>
    assert.rejects(sandbox(model(sent, [answer])), (e: Error & { usage?: typeof usage }) => {
      assert.match(e.message, /the next step would have passed the spending cap of \$0\.1 for one read/);
      usage = e.usage;
      return true;
    }),
  );
  const usd = (usage!.inputTokens * 4 + usage!.outputTokens * 20) / 1_000_000;
  assert.ok(usage!.complete === false && usd > 0 && usd <= 0.1, `about $${usd}`);
  // The request asks the vendor to cache the loop's re-reads, and limits output to what the cap can pay for.
  const call = sent.find((s) => s.path === "/v1/messages")!.body!;
  assert.deepEqual(call.cache_control, { type: "ephemeral" });
  assert.ok((call.max_tokens as number) <= 5_000, String(call.max_tokens));
});

test("an answer already finished is kept when its final report passes the cap, and the overrun is said", async () => {
  const answer = { steps: 1, resultChars: 10, inputTokens: 1_000, finalInput: 76_399, finalOutput: 8_670 };
  const got = await withEnv({ READER_MAX_USD_PER_READ: "0.40" }, () => sandbox(model([], [answer])));
  assert.deepEqual([got.usage!.inputTokens, got.usage!.outputTokens, got.usage!.complete], [76_399, 8_670, true]);
  assert.match(got.notes![0], /cost about \$0\.479, past the spending cap of \$0\.4.*finished answer was kept/);
});

test("a request's tokens are measured by the vendor's counting call before any read, with nothing generated", async () => {
  const sent: Sent[] = [];
  const reader = await openReader({ dataDir: tmp(), model: model(sent, []) });
  const p = await reader.plan(
    { file: join(ROOT, "examples/files/2-stock-export-quorrin.xlsx"), schema: loadSchema("price_list") },
    { count: true },
  );
  assert.equal(p.inputTokens, 2345);
  assert.deepEqual(
    sent.map((s) => s.path),
    ["/v1/messages/count_tokens"],
  );
  const blocks = (sent[0].body!.messages as Array<{ content: Array<{ text: string }> }>)[0].content;
  assert.equal(blocks.length, 2);
  assert.match(blocks[1].text, /QH-0104/);
  reader.close();
});

test("the cap is never rounded up: a call it cannot pay for is not sent, for the parser or for a page", async () => {
  assert.equal(affordableOutput("claude-opus-5-5", 0.1, 0.099, 30_000, 64_000), 0);
  assert.equal(affordableOutput("claude-opus-5-5", 0.1, 0, 1_000, 64_000), 4_800);
  // A page with nothing left of the cap: refused before any call.
  const none: Sent[] = [];
  await assert.rejects(
    model(none, []).page({
      instruction: "made-up",
      schema: PARTS,
      fileName: "a.pdf",
      pageNo: 1,
      text: "t",
      signal: new AbortController().signal,
      budgetUsd: 0,
    }),
    /cannot pay for this page/,
  );
  assert.equal(none.length, 0);
  // A page with a little left: its output is limited to what that pays for.
  const some: Sent[] = [];
  await model(some, [{ text: '{"no_rows": true}\n', stop: "end_turn" }]).page({
    instruction: "made-up",
    schema: PARTS,
    fileName: "a.pdf",
    pageNo: 1,
    text: "t",
    signal: new AbortController().signal,
    budgetUsd: 0.01,
  });
  assert.ok((some[0].body!.max_tokens as number) <= 500, String(some[0].body!.max_tokens));
  // The parser call: a cap already spent sends no message at all.
  const parser: Sent[] = [];
  await withEnv({ READER_MAX_USD_PER_READ: "0.00001" }, () =>
    assert.rejects(sandbox(model(parser, [])), /spending cap of \$0\.00001 for one read/),
  );
  assert.ok(!parser.some((x) => x.path === "/v1/messages"));
});

test("a page answer cut off at its limit is not used, but what it cost is carried with the failure", async () => {
  await assert.rejects(
    model([], [{ text: '{"cells":{}}\n', stop: "max_tokens", inputTokens: 300, outputTokens: 900 }]).page({
      instruction: "made-up",
      schema: PARTS,
      fileName: "a.pdf",
      pageNo: 1,
      text: "t",
      signal: new AbortController().signal,
    }),
    (e: Error & { usage?: { outputTokens: number; inputTokens: number } }) => {
      assert.match(e.message, /cut off .* so none of it was used/);
      assert.deepEqual([e.usage?.inputTokens, e.usage?.outputTokens], [300, 900]);
      return true;
    },
  );
});

test("a resumed turn's output limit counts the whole conversation it re-reads, not the instruction alone", async () => {
  const sent: Sent[] = [];
  const first = {
    steps: 2,
    resultChars: 30_000,
    inputTokens: 4_000,
    finalInput: 4_000,
    finalOutput: 200,
    stop: "pause_turn",
  };
  const second = { steps: 1, resultChars: 10, inputTokens: 15_000, finalInput: 15_000, finalOutput: 100 };
  await withEnv({ READER_MAX_USD_PER_READ: "0.40" }, () => sandbox(model(sent, [first, second])));
  const calls = sent.filter((x) => x.path === "/v1/messages").map((x) => x.body!.max_tokens as number);
  assert.equal(calls.length, 2);
  assert.ok(calls[1] < calls[0] - 400, `${calls[0]} then ${calls[1]}`);
});

test("tasks 016 and 017: the figures written up are what replaying the recorded real answers gives, scored against the keys", async () => {
  const cases = loadGolden(join(ROOT, "eval", "golden")).filter((c) =>
    ["ex-01", "ex-02", "ex-04"].some((id) => c.id.startsWith(id)),
  );
  const reader = await openReader({ dataDir: tmp(), model: replayModel(join(ROOT, "eval", "recordings-first")) });
  const t = (await runEval(reader, cases)).totals;
  reader.close();
  assert.deepEqual([t.read, t.right, t.keptRaw, t.wrong, t.missed, t.invented], [3, 213, 3, 0, 0, 0]);
  const doc = readFileSync(join(ROOT, "docs", "FIRST-REAL-READ.md"), "utf8");
  assert.match(doc, /\| All\s+\| 213\s+\| 3\s+\| 0\s+\| 0\s+\| 0\s+\|/);
  // Every cost and token count in the write-up is in a run log.
  const logs = readdirSync(join(ROOT, "docs", "runs"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => readFileSync(join(ROOT, "docs", "runs", f), "utf8"))
    .join("\n");
  for (const figure of [
    "$0.3109",
    "$0.2520",
    "$0.4790",
    "$0.2470",
    "43,738",
    "6,798",
    "48,251",
    "2,952",
    "76,399",
    "8,670",
    "23,809",
    "7,774",
    "67.7 s",
    "41.2 s",
    "202.1 s",
    "69.2 s",
  ]) {
    assert.ok(doc.includes(figure), `${figure} in the write-up`);
    assert.ok(logs.includes(figure), `${figure} in a run log`);
  }
});

test("task 116: every address a call goes to is in the table of SECURITY.md, and the table names no other", async () => {
  const sent: Sent[] = [];
  const m = model(sent, [
    { text: "done", stop: "end_turn" },
    { text: "{}", stop: "end_turn" },
  ]);
  await sandbox(m);
  await page(m);
  await m.count!({ instruction: "made-up", texts: ["made-up"] });
  const table = readFileSync(join(import.meta.dirname, "..", "SECURITY.md"), "utf8");
  const named = [...table.matchAll(/^\| `([a-z0-9.-]+)` \|/gm)].map((x) => x[1]);
  assert.deepEqual([...new Set(sent.map((s) => s.host))], [...new Set(named)]);
});
