/**
 * Plug in your own model: anything with a name and two functions. Here it is a fake that hands back one row, to show the
 * contract and that every row still goes through Reader's own checks.
 *   npx tsx examples/toolkit/3-your-own-model.ts
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReader, parseSchema, type Model } from "../../src/index";

const mine: Model = {
  name: "my-own-model",
  // Given the file in a sandbox and an instruction, hand back rows.jsonl, report.json and parser.py.
  async sandbox() {
    const row = {
      page: 1,
      code: { value: "X-1", raw: "X-1", page: 1 },
      price: { value: "twelve", raw: "twelve", page: 1 },
    };
    return {
      callMs: 1,
      files: [
        { name: "rows.jsonl", text: JSON.stringify(row) },
        { name: "report.json", text: JSON.stringify({ pages: 1, rounds: [], flagged_pages: [] }) },
      ],
    };
  },
  // One page that the parser could not read, read alone: its rows as JSON lines.
  async page() {
    return '{"no_rows": true}';
  },
};
const schema = parseSchema({
  name: "items",
  row: "one item",
  key: ["code"],
  fields: [
    { name: "code", type: "text" },
    { name: "price", type: "number" },
  ],
});
const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "toolkit-")), model: mine });
const r = await reader.read({ file: { name: "made-up.txt", bytes: Buffer.from("X-1 costs twelve") }, schema });
// The model said "twelve" for a number: Reader stores no value, keeps the words, and flags it.
console.log(r.status, r.rows[0].cells.price.value, r.rows[0].cells.price.raw);
console.log(r.flags.find((f) => f.includes("price")));
reader.close();
