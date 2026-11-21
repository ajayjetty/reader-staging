import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { keyPath, KEYS, keyText } from "../examples/keys";
import { storedRow } from "../src/handback";
import { openReader, standInModel } from "../src/index";
import { loadSchema } from "../src/schema";
import { score, scoreSaid, type AnswerKey } from "../src/score";
import { FILES, PARTS, tmp } from "./helpers";

const row = (o: Record<string, unknown>) => storedRow(PARTS, { page: 1, ...o }, "t", []);
const key = (...rows: AnswerKey["rows"]): AnswerKey => ({ schema: "parts", file: "t", rows });

test("task 013: every field lands in exactly one of right, kept raw, wrong, missed, invented", () => {
  const s = score(
    PARTS,
    key({ sku: "A-1", price: 2.5, weight: 1, qty: 3, stocked: true, grade: { printed: "Premium" } }),
    [
      row({
        sku: "a-1 ",
        price: { value: 2.5, unit: "usd_per_each", raw: "$2.50" },
        weight: { value: 1.1, unit: "kg", raw: "1.1 kg" },
        qty: null,
        stocked: true,
        seen: { value: "2026-01-01", raw: "Jan 1" },
        grade: { value: null, raw: "Premium" },
      }),
    ],
  );
  // sku, price, stocked right, and contact rightly not stated; grade kept raw; weight wrong; qty missed; seen invented.
  assert.deepEqual([s.right, s.keptRaw, s.wrong, s.missed, s.invented], [4, 1, 1, 1, 1]);
  assert.deepEqual(
    s.misses.map((m) => [m.field, m.outcome]),
    [
      ["weight", "wrong"],
      ["qty", "missed"],
      ["seen", "invented"],
    ],
  );
  assert.match(scoreSaid(s).join("\n"), /invented: a-1 seen: the key says not stated; read "2026-01-01"/);
});

test("task 013: rows the read lacks are missed, rows it adds are invented, a second printing pairs with the second", () => {
  const s = score(PARTS, key({ sku: "A", price: 1 }, { sku: "A", price: 2 }, { sku: "B", price: 3 }), [
    row({ sku: "A", price: { value: 1, unit: "usd_per_each", raw: "1" } }),
    row({ sku: "A", price: { value: 2, unit: "usd_per_each", raw: "2" } }),
    row({ sku: "C", price: { value: 9, unit: "usd_per_each", raw: "9" } }),
  ]);
  assert.deepEqual([s.rowsMissing, s.rowsExtra, s.missed, s.invented, s.wrong], [["b"], ["c"], 2, 2, 0]);
  // Words kept where the key says the file prints none are wrong, not right; words kept where a value was printed are missed.
  const w = score(PARTS, key({ sku: "A", price: null, qty: 4 }), [
    row({ sku: "A", price: { value: null, raw: "ask" }, qty: { value: null, raw: "four" } }),
  ]);
  assert.deepEqual([w.wrong, w.missed], [1, 1]);
  // Numbers to six places; words without regard to case.
  const near = score(PARTS, key({ sku: "HEX Bolt", weight: 0.997903 }), [
    row({ sku: "hex bolt", weight: { value: 0.9979032, unit: "kg", raw: "2.2 lb" } }),
  ]);
  assert.deepEqual([near.wrong, near.missed, near.invented], [0, 0, 0]);
});

test("task 014: the answer keys on disk are the ones the example data gives, and the stand-in scores full marks on all nine files", async () => {
  const schema = loadSchema("price_list");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  assert.equal(KEYS.length, 9);
  for (const k of KEYS) {
    assert.equal(readFileSync(keyPath(k.file), "utf8"), keyText(k), `${k.file}: run npm run examples`);
    const r = await reader.read({ file: join(FILES, k.file), schema });
    if (k.refused) {
      assert.equal(r.status, "failed", k.file);
      continue;
    }
    const s = score(schema, k, reader.store.readingsOfRun(r.runId!));
    assert.deepEqual(
      [s.wrong, s.missed, s.invented, s.rowsMissing, s.rowsExtra],
      [0, 0, 0, [], []],
      `${k.file}: ${scoreSaid(s).join(" | ")}`,
    );
    assert.ok(s.right > 0);
  }
  // The keys bite: one wrong price in a key is found.
  const bent = structuredClone(KEYS[0]);
  bent.rows[0].unit_price = 0.99;
  bent.rows[1].lead_time = null;
  const again = await reader.read({ file: join(FILES, KEYS[0].file), schema });
  const s = score(schema, bent, reader.store.readingsOfRun(again.runId!));
  assert.deepEqual([s.wrong, s.invented], [1, 1]);
  reader.close();
});
