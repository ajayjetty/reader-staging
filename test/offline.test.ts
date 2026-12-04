/**
 * READER_OFFLINE. Each case runs in a process of its own, because the refusal holds for as long as the process does.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { FILES, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const run = (code: string, offline: string) =>
  spawnSync(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", "--import", "tsx", "--input-type=module", "-e", code],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, ANTHROPIC_API_KEY: "made-up-not-a-key", READER_MODE: "", READER_OFFLINE: offline },
    },
  );
const START = `
  import { createServer } from "node:http";
  import { openReader, loadSchema } from ${JSON.stringify(join(ROOT, "src", "index.ts"))};
  const schema = loadSchema("price_list");
  const reader = await openReader({ dataDir: ${JSON.stringify(tmp())} });
`;

test("task 112: offline, with a key set: no model is called and the read says why; a column map still reads; only this machine is reached", () => {
  const got = run(
    `${START}
    const pdf = await reader.read({ file: ${JSON.stringify(join(FILES, "1-price-list-brindlewick.pdf"))}, schema });
    const csv = await reader.read({
      file: { name: "a.csv", bytes: Buffer.from("code,cost\\nA-1,2\\n") },
      schema,
      map: { schema: "price_list", columns: { sku: "code", unit_price: { heading: "cost", unit: "usd_per_each" } } },
    });
    const out = await fetch("https://example.com/").then(() => "reached", (e) => String(e.cause?.message ?? e.message));
    const server = createServer((_, res) => res.end("here")).listen(0, "127.0.0.1");
    await new Promise((ok) => server.once("listening", ok));
    const here = await (await fetch("http://127.0.0.1:" + server.address().port)).text();
    console.log(JSON.stringify({ model: reader.model, pdf: [pdf.status, pdf.message], csv: csv.status, out, here }));
    process.exit(0);`,
    "1",
  );
  assert.equal(got.status, 0, got.stderr);
  const said = JSON.parse(got.stdout) as { model: string; pdf: string[]; csv: string; out: string; here: string };
  assert.equal(said.pdf[0], "failed");
  assert.match(said.pdf[1], /READER_OFFLINE is set, so no model was called/);
  assert.deepEqual([said.csv, said.here], ["saved", "here"]);
  assert.match(said.out, /READER_OFFLINE is set, so nothing was sent to example\.com/);
});

test("task 112: a READER_OFFLINE that is neither 1 nor 0 is refused, never taken for off", () => {
  const got = run(START, "yes");
  assert.notEqual(got.status, 0);
  assert.match(got.stderr, /READER_OFFLINE is "yes"; it is 1 or 0/);
});
