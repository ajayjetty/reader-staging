/**
 * THE MODEL FILE, DRIVEN FOR REAL OVER A PRETEND NETWORK (see fakeVendor.ts). No key, no call out. These show what Reader
 * sends to the vendor and what it does with each kind of answer. They do not show that the real model reads a file.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { anthropicModel, PAGE_TOKENS_MOST } from "../src/model/anthropic";
import { fakeVendor, type Answer, type Sent } from "./fakeVendor";
import { PARTS } from "./helpers";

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
    /^Error: the model declined to read this file$/,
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
        /the model's connection said nothing for 0 s and the call was given up as stuck \(READER_STUCK_MS/,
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
