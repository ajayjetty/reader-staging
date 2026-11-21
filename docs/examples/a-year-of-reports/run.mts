/**
 * A YEAR OF MONTHLY REPORTS INTO ONE TABLE OVER TIME. Reads the eleven monthly price lists in ./files (July never arrived),
 * each by a column map, and lays the readings out as a series: one row per item per month. No model, no key.
 * Run: npm run example:year
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchema, openReader, standInModel } from "../../../src/index.ts";
import { HERE, makeYear } from "./make.ts";

export async function run(out: string | null = join(HERE, "out")) {
  const months = await makeYear();
  const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "reader-year-")), model: standInModel() });
  const schema = loadSchema("price_list");
  const reads = [];
  for (const m of months)
    if (m.path)
      reads.push({
        date: m.month.date,
        ...(await reader.read({ file: m.path, schema, sourceKind: "supplier_price_list", map: m.map })),
      });
  const series = reader.series(schema),
    gaps = reader.gaps(schema, "month"),
    lastChange = reader.diff(schema),
    overYear = reader.diff(schema, "2026-01-01", "2026-12-01");
  const wide = reader.seriesCsv(schema, "wide"),
    long = reader.seriesCsv(schema, "long");
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "price_series_wide.csv"), wide);
    writeFileSync(join(out, "price_series_long.csv"), long);
  }
  reader.close();
  return { months, reads, series, gaps, lastChange, overYear, wide, long };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { reads, series, gaps, overYear } = await run();
  console.log(`A year of one supplier's price list: ${reads.length} monthly files read by column map (no model).\n`);
  console.log(`THE SERIES: ${series.length} rows, one per item per month, in ${gaps.dates.length} months.\n`);
  const items = Array.from(new Set(series.map((r) => r.key)));
  console.log(`  ${"item".padEnd(8)}${gaps.dates.map((d) => d.slice(5, 7).padStart(7)).join("")}`);
  for (const k of items)
    console.log(
      `  ${k.toUpperCase().padEnd(8)}${gaps.dates
        .map((d) => {
          const r = series.find((x) => x.key === k && x.date === d);
          const c = r?.cells.unit_price;
          return (r ? (c!.value == null ? `[${c!.raw}]` : String(c!.value)) : "").padStart(7);
        })
        .join("")}`,
    );
  console.log(
    `\n  (unit price in US dollars each; a blank is a month the item is not on the list; [POA] is what the file printed)\n`,
  );
  console.log("WHAT IS MISSING, reported and not filled:");
  for (const m of gaps.missing)
    console.log(
      `  ${m.key.toUpperCase()} is on the lists from ${m.first} to ${m.last}, but not on ${m.absent.join(", ")}`,
    );
  console.log(`  Not on the latest list: ${gaps.notInLatest.map((k) => k.toUpperCase()).join(", ") || "none"}`);
  console.log(`  Told that a list comes every month, Reader names the month with no file: ${gaps.noFile.join(", ")}\n`);
  console.log(
    `JANUARY TO DECEMBER: ${overYear.appeared.length} item appeared, ${overYear.gone.length} is no longer listed, ${overYear.changed.length} values changed.`,
  );
  for (const c of overYear.changed.filter((x) => x.field === "unit_price"))
    console.log(
      `  ${c.key.toUpperCase()} price: ${c.from} to ${c.to} (${c.share != null ? `${c.share > 0 ? "+" : ""}${Math.round(c.share * 1000) / 10}%` : ""})`,
    );
  console.log(`\nWrote docs/examples/a-year-of-reports/out/price_series_wide.csv and price_series_long.csv.`);
}
