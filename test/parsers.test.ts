import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { openReader } from "../src/index";
import { fakeModel, line, PARTS, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const list = (n: number) => ({ name: `list-${n}.txt`, bytes: Buffer.from(`Parts list\ncode cost\nA-${n} 1.00\n`) });

test("task 110: a kept parser can be listed, read, approved and set aside; a fix after the approval is said, and both texts are there to compare", async () => {
  const dataDir = tmp();
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const made = { rows: line("A-1", 1), program: "# first", calls };
  const reader = await openReader({ dataDir, model: fakeModel(made) });
  await reader.read({ file: list(1), schema: PARTS });
  const [p] = reader.store.parsers();
  assert.deepEqual([p.schema, p.file, p.program, p.uses, p.approved], ["parts", "list-1.txt", "# first", 1, null]);
  assert.deepEqual(
    [reader.store.approveParser(p.id, { who: "Made-up Reviewer" }).approved!.by, reader.store.parsers().length],
    ["Made-up Reviewer", 1],
  );
  // Set aside and brought back: it is used again, as the next read shows.
  assert.ok(reader.store.setParserAside(p.id).setAsideAt);
  assert.equal(reader.store.setParserAside(p.id, true).setAsideAt, null);
  reader.close();

  // The model puts it right: the approval is for the earlier words, and both are kept.
  const second = await openReader({
    dataDir,
    model: fakeModel({ ...made, rows: line("A-2", 1), program: "# fixed" }),
  });
  await second.read({ file: list(2), schema: PARTS });
  assert.equal(calls.cached.at(-1), true);
  const after = second.store.parsers()[0];
  assert.deepEqual(
    [after.program, after.approved!.program, after.approved!.changedSince],
    ["# fixed", "# first", true],
  );

  // Set aside: the next file of the layout is read with no kept parser, and the new one takes its place.
  second.store.setParserAside(after.id);
  await second.read({ file: list(3), schema: PARTS });
  assert.equal(calls.cached.at(-1), false);
  assert.deepEqual([second.store.parsers().length, second.store.parsers()[0].setAsideAt], [1, null]);
  assert.throws(() => second.store.approveParser(99), /no kept parser 99/);
  second.close();

  const cli = (...a: string[]) =>
    spawnSync(process.execPath, [join(ROOT, "bin", "reader.mjs"), "parsers", ...a], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, READER_DATA: dataDir, READER_MODE: "standin" },
    });
  assert.match(
    cli("list").stdout,
    /#1 parts; as in list-3\.txt; used 3 times; CHANGED since Made-up Reviewer approved it/,
  );
  assert.match(cli("show", "1").stdout, /# fixed/);
  assert.match(cli("show", "1", "--approved").stdout, /# first/);
  assert.match(cli("approve", "1", "--who", "Made-up Reviewer").stdout, /is approved by Made-up Reviewer/);
  assert.match(cli("list").stdout, /; approved by Made-up Reviewer/);
});
