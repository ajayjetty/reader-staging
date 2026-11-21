/**
 * TWELVE SUPPLIERS, TWELVE SPREADSHEETS, ONE TABLE. Reads the twelve made-up price lists in ./files, each by its own column
 * map, into one table. No model, no key, nothing sent anywhere. Run: npm run example:suppliers
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchema, openReader, standInModel } from "../../../src/index.ts";
import { HERE, makeAll } from "./make.ts";

export async function run(out: string | null = join(HERE, "out")) {
  const files = await makeAll();
  // A store of its own, empty each time, so the example always tells the same story.
  const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "reader-suppliers-")), model: standInModel() });
  const schema = loadSchema("price_list");
  const reads = [];
  // Each file is read under its supplier's name, as it would arrive ("quorrin-hardware.xlsx"), so a value's source names the supplier.
  for (const f of files)
    reads.push({
      supplier: f.supplier,
      ...(await reader.read({
        file: {
          name: `${f.supplier.toLowerCase().replace(/[^a-z]+/g, "-")}${extname(f.file)}`,
          bytes: readFileSync(f.file),
        },
        schema,
        sourceKind: "supplier_sheet",
        map: f.map,
      })),
    });
  const rows = reader.rows(schema),
    conflicts = reader.conflicts(schema);
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "price_list.csv"), reader.export(schema, "csv"));
    writeFileSync(join(out, "price_list.json"), reader.export(schema, "json"));
  }
  const history = reader.history(schema, "ic-1001");
  reader.close();
  return { reads, rows, conflicts, history };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { reads, rows, conflicts, history } = await run();
  console.log("Twelve suppliers, twelve layouts, read by column map (no model):\n");
  for (const r of reads)
    console.log(
      `  ${r.status === "saved" ? "read" : "FAILED"}  ${r.supplier.padEnd(28)} ${String(r.rows.length).padStart(2)} rows  ${r.flags.length} flag${r.flags.length === 1 ? "" : "s"}`,
    );
  console.log(`\nONE TABLE: ${rows.length} items, each field from the newest list that states it.\n`);
  const say = (r: Record<string, unknown>, f: string) =>
    r[f] == null
      ? r[`${f}__raw`] !== "Not stated"
        ? `[${r[`${f}__raw`]}]`
        : "not stated"
      : `${r[f]}${r[`${f}__unit`] ? ` ${r[`${f}__unit`]}` : ""}`;
  console.log(`  ${"item".padEnd(9)}${"description".padEnd(30)}${"price".padEnd(22)}${"weight".padEnd(15)}price from`);
  for (const r of rows)
    console.log(
      `  ${String(r.sku).padEnd(9)}${String(r.description).slice(0, 28).padEnd(30)}${say(r, "unit_price").padEnd(22)}${say(r, "weight").padEnd(15)}${r.unit_price__file ?? ""}${r.unit_price__cell ? `, cell ${r.unit_price__cell}` : ""}`,
    );
  console.log(
    `\n${conflicts.length} disagreements between suppliers are on record, each with both values and why one shows.`,
  );
  console.log(`\nOne item across the suppliers that list it (IC-1001), newest first:`);
  for (const h of history) {
    const c = (h.cells as Record<string, { value: unknown; raw: string }>).unit_price;
    console.log(`  ${h.observed_on}  ${c.value ?? `[${c.raw}]`}`);
  }
  console.log(`\nWrote docs/examples/twelve-suppliers/out/price_list.csv and price_list.json.`);
}
