/**
 * Read a messy sheet into typed rows with no model and no key, then use them in your own code.
 *   npx tsx examples/toolkit/1-read-a-sheet.ts
 */
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSchema, openReader, standInModel } from "../../src/index";

const here = import.meta.dirname;
const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "toolkit-")), model: standInModel() });
const schema = loadSchema("price_list");
const result = await reader.read({
  file: join(here, "..", "files", "2-stock-export-quorrin.xlsx"),
  schema,
  map: JSON.parse(readFileSync(join(here, "..", "maps", "2-stock-export-quorrin.map.json"), "utf8")),
});
console.log(result.status, result.message);
// Every value carries its unit, its basis, the words as printed, and where it was.
for (const row of result.rows.slice(0, 3)) {
  const p = row.cells.unit_price;
  console.log(row.cells.sku.value, p.value, p.unit, `printed "${p.raw}"`, `cell ${p.cell ?? "?"}`);
}
reader.close();
