import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const run = (name: string) =>
  spawnSync(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", "--import", "tsx", join(ROOT, "examples", "toolkit", name)],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, ANTHROPIC_API_KEY: "" },
    },
  );

test("plan build 19: the toolkit's three examples run with no key and show what they say they show", () => {
  const one = run("1-read-a-sheet.ts");
  assert.equal(one.status, 0, one.stderr);
  assert.match(one.stdout, /^saved Finished 2-stock-export-quorrin\.xlsx: 8 rows read, 8 kept/);
  assert.match(one.stdout, /QH-0101 0\.021 usd_per_each printed "0\.021" cell D\d+/);
  const two = run("2-your-own-schema.ts");
  assert.equal(two.status, 0, two.stderr);
  assert.match(two.stdout, /\[ 'M-1', '2026-12-01', null, 'n\/a' \]/);
  assert.match(two.stdout, /^meter,meter__unit,meter__basis,meter__raw,meter__page/m);
  const three = run("3-your-own-model.ts");
  assert.equal(three.status, 0, three.stderr);
  assert.match(three.stdout, /^saved null twelve$/m);
  assert.match(three.stdout, /price "twelve" is not a number; stored as none with its raw "twelve"/);
});
