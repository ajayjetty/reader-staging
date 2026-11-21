import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel, watch, watchOnce } from "../src/index";
import { fakeModel, line, PARTS, tmp } from "./helpers";

const MAP = { schema: "parts", columns: { sku: "code", price: "cost" } };
const csv = (rows: string) => `code,cost\n${rows}`;

test("task 121: files put in a folder are read and moved to done/; what cannot be read goes to failed/ with why; nothing is read twice", async () => {
  const dir = tmp(),
    inbox = join(dir, "inbox");
  mkdirSync(inbox);
  const calls = { sandbox: 0, page: [] as number[], cached: [] as boolean[] };
  const reader = await openReader({ dataDir: join(dir, "data"), model: fakeModel({ rows: line("M-1", 9), calls }) });
  writeFileSync(join(inbox, "a.csv"), csv("A-1,1.00\nA-2,2.00\n"));
  writeFileSync(join(inbox, "photo.png"), "not a table");
  writeFileSync(join(inbox, ".hidden"), "x");
  mkdirSync(join(inbox, "a-folder"));
  const first = await watchOnce(reader, inbox, { schema: PARTS, map: MAP });
  assert.deepEqual(
    first.map((r) => [r.file, r.how, r.result?.status ?? null]),
    [
      ["a.csv", "the folder's column map", "saved"],
      ["photo.png", "not read", null],
    ],
  );
  assert.deepEqual(
    [
      readdirSync(join(inbox, "done")),
      readdirSync(join(inbox, "failed")).sort(),
      existsSync(join(inbox, "a.csv")),
      existsSync(join(inbox, ".hidden")),
    ],
    [["a.csv"], ["photo.png", "photo.png.why.txt"], false, true],
  );
  assert.match(
    readFileSync(join(inbox, "failed", "photo.png.why.txt"), "utf8"),
    /"photo.png" is a kind of file that is not read \(png\)/,
  );
  assert.deepEqual([reader.rows(PARTS).map((r) => r.sku), calls.sandbox], [["A-1", "A-2"], 0]);
  // A second look finds nothing waiting.
  assert.deepEqual(await watchOnce(reader, inbox, { schema: PARTS, map: MAP }), []);

  // NO MAP GIVEN FOR THE FOLDER: the map that read a.csv was kept for its layout, so the next file of that layout is read by it, with no model.
  writeFileSync(join(inbox, "b.csv"), csv("B-1,3.00\n"));
  // A file of another layout has no saved map: it goes to the model.
  writeFileSync(join(inbox, "c.csv"), "ref,colour,size,grade\nZ,red,2,b\n");
  const second = await watchOnce(reader, inbox, { schema: PARTS });
  assert.deepEqual(
    second.map((r) => [r.file, r.how, r.result!.status]),
    [
      ["b.csv", "a column map saved for its layout", "saved"],
      ["c.csv", "the model", "saved"],
    ],
  );
  assert.deepEqual([calls.sandbox, reader.rows(PARTS).map((r) => r.sku)], [1, ["A-1", "A-2", "B-1", "M-1"]]);
  // A file of the same name arriving again does not write over the one in done/.
  writeFileSync(join(inbox, "a.csv"), csv("A-1,1.50\n"));
  const third = await watchOnce(reader, inbox, { schema: PARTS });
  assert.deepEqual(
    [third[0].movedTo.endsWith("a (2).csv"), readdirSync(join(inbox, "done")).sort()],
    [true, ["a (2).csv", "a.csv", "b.csv", "c.csv"]],
  );
  // A file that fails its read (an empty one) goes to failed/ with the read's own sentence.
  writeFileSync(join(inbox, "empty.csv"), "  ");
  const fourth = await watchOnce(reader, inbox, { schema: PARTS });
  assert.match(readFileSync(`${fourth[0].movedTo}.why.txt`, "utf8"), /empty.csv was not read: it holds no text/);
  reader.close();
});

test("task 121: a watched folder reads a file only once its size has stopped changing, and stops when told", async () => {
  const dir = tmp(),
    inbox = join(dir, "inbox");
  mkdirSync(inbox);
  const reader = await openReader({ dataDir: join(dir, "data"), model: standInModel() });
  const stop = new AbortController();
  const seen: string[] = [];
  writeFileSync(join(inbox, "a.csv"), csv("A-1,1.00\n"));
  const running = watch(reader, inbox, {
    schema: PARTS,
    map: MAP,
    everyMs: 40,
    signal: stop.signal,
    onResult: (r) => {
      seen.push(r.file);
    },
  });
  // The first look only notes its size; a later look, finding it unchanged, reads it.
  for (let i = 0; i < 100 && !seen.length; i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.deepEqual(seen, ["a.csv"]);
  stop.abort();
  await running;
  assert.equal(reader.rows(PARTS).length, 1);
  reader.close();
});
