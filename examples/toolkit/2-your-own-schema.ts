/**
 * Define your own rows in code, read a CSV by a column map, and get the table and the CSV export.
 *   npx tsx examples/toolkit/2-your-own-schema.ts
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReader, parseSchema, standInModel } from "../../src/index";

const schema = parseSchema({
  name: "meter_readings",
  row: "one meter read on one day",
  key: ["meter", "read_on"],
  fields: [
    { name: "meter", type: "text" },
    { name: "read_on", type: "date" },
    { name: "kwh", type: "number" },
  ],
});
const csv = "Meter,Date,kWh\nM-1,2026-11-01,1204.5\nM-1,2026-12-01,n/a\nM-2,2026-11-01,88\n";
const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "toolkit-")), model: standInModel() });
const r = await reader.read({
  file: { name: "meters.csv", bytes: Buffer.from(csv) },
  schema,
  map: { schema: "meter_readings", columns: { meter: "Meter", read_on: "Date", kwh: "kWh" } },
});
console.log(r.message);
// "n/a" is not a number: no value, its words kept. Nothing is guessed.
console.log(reader.rows(schema).map((x) => [x.meter, x.read_on, x.kwh, x.kwh__raw]));
// The export carries every value's unit, basis, printed words, page, cell, file and who corrected it.
console.log(reader.export(schema, "csv").split("\n")[0]);
reader.close();
