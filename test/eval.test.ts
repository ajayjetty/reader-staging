import assert from "node:assert/strict";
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
  for (const c of examples) assert.deepEqual({ rows: c.key.rows, refused: !!c.key.refused }, { rows: KEYS.find((k) => k.file === c.key.file)!.rows, refused: !!KEYS.find((k) => k.file === c.key.file)!.refused }, c.id);
  const dir = tmp();
  mkdirSync(join(dir, "bad"));
  writeFileSync(join(dir, "bad", "case.json"), JSON.stringify({ schema: "price_list", file: "not-there.pdf", rows: [] }));
  assert.throws(() => loadGolden(dir), /names a file that is not there/);
});

test("task 024: the eval reads the golden set and writes a scorecard; the committed stand-in card is what a fresh run gives", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const cases = loadGolden(GOLDEN).filter((c) => c.id.startsWith("ex-"));
  const card = await runEval(reader, cases);
  reader.close();
  assert.deepEqual([card.totals.wrong, card.totals.missed, card.totals.invented, card.totals.failed, card.totals.refusalsExpected, card.totals.refusalsMissed], [0, 0, 0, 0, 2, 0]);
  const md = scorecardMarkdown(card);
  assert.match(md, /This card proves that the eval runs, and nothing more/);
  // THE GATE: the committed card equals a fresh run. A change that moves a number shows up here and in the diff.
  const committed = readFileSync(join(ROOT, "eval", "scorecards", "stand-in.md"), "utf8");
  if (loadGolden(GOLDEN).length === cases.length) assert.equal(md, committed, "the stand-in scorecard changed: run npm run eval, and say why in the commit");
});

test("task 024: a model that invents, misses and gets one wrong is scored as that, and a file read that should be refused is counted", async () => {
  const cases = loadGolden(GOLDEN).filter((c) => c.id === "ex-08" || c.id === "ex-09");
  // For the CSV: one right row, one wrong price, an item that is not in the file (its code and its price are both invented), and two rows left out.
  const csv = [line("QH-0101", 0.024, { description: "Self-tapping screw 4.2 x 19", unit_price: { value: 0.024, unit: "usd_per_each", raw: "0.024" }, price: undefined }),
    line("QH-0201", 0, { unit_price: { value: 0.99, unit: "usd_per_each", raw: "0.99" }, description: "Hose clamp 16 to 27 mm", price: undefined }),
    line("ZZ-1", 0, { unit_price: { value: 5, unit: "usd_per_each", raw: "5" }, price: undefined })].join("\n");
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows: csv }) });
  // The old Excel file is refused before any model is asked, so that case still passes; the CSV case carries the faults.
  const card = await runEval(reader, cases);
  reader.close();
  const s = card.cases[0].score!;
  assert.deepEqual([s.wrong, s.invented, s.rowsMissing, s.rowsExtra, card.cases[1].refusal], [1, 2, ["qh-0303", "qh-0304"], ["zz-1"], "expected"]);
  assert.ok(s.missed >= 3);
  assert.match(scorecardMarkdown(card), /wrong: qh-0201 unit_price/);
});
