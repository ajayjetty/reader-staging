import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { runQueue } from "../src/queue";
import { tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const SCHEMA = { name: "queued", row: "one", key: ["sku"], fields: [{ name: "sku", type: "text" }] };
function folder(n: number) {
  const dir = tmp();
  const schema = join(dir, "schema.json"),
    map = join(dir, "map.json");
  writeFileSync(schema, JSON.stringify(SCHEMA));
  writeFileSync(map, JSON.stringify({ schema: "queued", columns: { sku: "code" } }));
  const files = Array.from({ length: n }, (_, i) => {
    const f = join(dir, `f${i + 1}.csv`);
    writeFileSync(f, `code\nS-${i + 1}\n`);
    return f;
  });
  return { dir, schema, map, files };
}

test("task 120, the part that is done: queued files are read once each, a failure does not stop the rest, a repeat is not queued twice", async () => {
  const { schema, map, files, dir } = folder(3);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  for (const path of [files[0], join(dir, "gone.csv"), files[1], files[2]]) reader.store.enqueue({ path, schema, map });
  assert.equal(reader.store.enqueue({ path: files[0], schema, map }), false);
  const r = await runQueue(reader);
  assert.deepEqual(r, { done: 3, failed: 1, interrupted: 0, waiting: 0 });
  assert.match(reader.store.listQueue()[1].said ?? "", /not there any more/);
  assert.equal(reader.documents().length, 3);
  // Nothing waiting: a second run reads nothing again.
  await runQueue(reader);
  assert.equal(reader.runs().length, 3);
  reader.close();
});

test("task 120, the part that is done: killed mid-read and started again, the rest are read; a model read cut off waits for a person's word", async () => {
  for (const byMap of [false, true]) {
    const { schema, map, files } = folder(3);
    const dataDir = tmp();
    const script = `
import { openReader } from ${JSON.stringify(join(ROOT, "src/index.ts"))};
import { runQueue } from ${JSON.stringify(join(ROOT, "src/queue.ts"))};
const reader = await openReader({ dataDir: ${JSON.stringify(dataDir)}, model: { name: "hangs", sandbox: () => new Promise(() => {}), page: async () => "" } });
for (const path of ${JSON.stringify(files)}) reader.store.enqueue({ path, schema: ${JSON.stringify(schema)}, map: ${byMap ? JSON.stringify(map) : "null"} });
${byMap ? "reader.read = () => new Promise(() => {});" : ""}
setInterval(() => {}, 1000);
setTimeout(() => console.log("reading"), 300);
await runQueue(reader);
`;
    const c = spawn(
      process.execPath,
      ["--disable-warning=ExperimentalWarning", "--import", "tsx", "--input-type=module", "-e", script],
      { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] },
    );
    const gone = new Promise((ok) => c.once("exit", ok));
    await new Promise<void>((ok) => c.stdout.on("data", (b: Buffer) => b.includes("reading") && ok()));
    c.kill("SIGKILL");
    await gone;
    const model = {
      name: "quick",
      sandbox: async () => ({
        callMs: 1,
        files: [
          { name: "rows.jsonl", text: '{"page":1,"sku":{"value":"X","raw":"X","page":1}}' },
          { name: "report.json", text: '{"pages":1,"rounds":[]}' },
        ],
      }),
      page: async () => "",
    };
    const reader = await openReader({ dataDir, model });
    const first = await runQueue(reader);
    if (byMap) assert.deepEqual(first, { done: 3, failed: 0, interrupted: 0, waiting: 0 });
    else {
      assert.deepEqual(first, { done: 2, failed: 0, interrupted: 1, waiting: 0 });
      assert.match(reader.store.listQueue()[0].said ?? "", /may have cost something/);
      assert.deepEqual(await runQueue(reader, { again: true }), { done: 3, failed: 0, interrupted: 0, waiting: 0 });
    }
    reader.close();
  }
});

test("task 127: the soak run's checks pass on a hundred files, and the lookups made once per file use an index", async () => {
  const c = spawn(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", "--import", "tsx", join(ROOT, "eval", "make", "soak.mts"), "100"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] },
  );
  let out = "";
  c.stdout.on("data", (b: Buffer) => (out += b));
  assert.equal(await new Promise((ok) => c.once("exit", ok)), 0, out);
  assert.match(out, /100 done, 0 failed\. 2000 of 2000 rows; 0 wrong prices/);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  for (const sql of [
    "UPDATE readings SET superseded_at = 'x' WHERE schema = 'a' AND doc_id = 1",
    "SELECT name FROM documents WHERE text_sha = 'a'",
    "SELECT name FROM documents WHERE name = 'a'",
    "SELECT * FROM corrections WHERE schema = 'a' AND row_key = 'b'",
    "DELETE FROM conflicts WHERE schema = 'a' AND row_key = 'b' AND kind = 'across_files'",
  ]) {
    const plan = reader.store.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as Array<{ detail: string }>;
    assert.ok(
      plan.every((p) => !/^SCAN/.test(p.detail)),
      `${sql}: ${plan.map((p) => p.detail).join("; ")}`,
    );
  }
  reader.close();
});
