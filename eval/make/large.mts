/**
 * A LARGE FILE, MEASURED (task 046): one made-up CSV of six columns read by column map into an empty store. It prints one
 * line of JSON: rows kept, what the prices written add up to (in cents), time, and the most memory held. No model.
 *
 *   npx tsx eval/make/large.mts [rows] [data folder to keep, or ""] [xlsx]     (200000 rows of CSV unless given; a folder of its own, removed after)
 */
import { execFileSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReader, standInModel } from "../../src/index";
import { parseSchema } from "../../src/schema";

const ROWS = Number(process.argv[2]) || 200_000;
const dir = mkdtempSync(join(tmpdir(), "reader-large-"));
const schema = parseSchema({
  name: "large",
  row: "one part",
  key: ["sku"],
  fields: [
    { name: "sku", type: "text" },
    { name: "what", type: "text" },
    { name: "price", type: "number", units: ["usd"] },
    { name: "pack", type: "integer" },
    { name: "seen", type: "date" },
    { name: "stocked", type: "boolean" },
  ],
});
const cents = (i: number) => (i * 37) % 10_000;
const path = join(dir, "large.csv");
const out = openSync(path, "w");
let want = 0;
const line = (i: number) =>
  `P-${i},Made-up part ${i},${(cents(i) / 100).toFixed(2)},${i % 9},2026-11-01,${i % 2 ? "Y" : "N"}\n`;
writeSync(out, "Code,What,Cost,Pack,Seen,Held\n");
for (let i = 0; i < ROWS; i += 1000) {
  let part = "";
  for (let k = i; k < Math.min(ROWS, i + 1000); k++) {
    want += cents(k);
    part += line(k);
  }
  writeSync(out, part);
}
// One row printed twice, so the lookup of a row already on file is exercised.
writeSync(out, line(0));
closeSync(out);
const book = process.argv[4] === "xlsx" ? join(dir, "large.xlsx") : null;
if (book)
  execFileSync(process.execPath, ["--import", "tsx", join(import.meta.dirname, "largebook.mts"), String(ROWS), book]);
const before = process.resourceUsage().maxRSS;
const reader = await openReader({ dataDir: process.argv[3] || join(dir, "data"), model: standInModel() });
const t0 = Date.now();
const r = await reader.read({
  file: book ?? path,
  schema,
  map: {
    schema: "large",
    columns: {
      sku: "Code",
      what: "What",
      price: { heading: "Cost", unit: "usd" },
      pack: "Pack",
      seen: "Seen",
      stocked: { heading: "Held", yes: ["Y"], no: ["N"] },
    },
  },
});
const ms = Date.now() - t0;
const peak = process.resourceUsage().maxRSS;
console.log(
  JSON.stringify({
    status: r.status,
    said: r.status === "saved" ? undefined : r.message,
    stored: r.stored,
    want,
    ms,
    peakMb: Math.round(peak / 1024),
    peakBeforeMb: Math.round(before / 1024),
  }),
);
reader.close();
rmSync(dir, { recursive: true, force: true });
