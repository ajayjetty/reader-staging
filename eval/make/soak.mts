/**
 * THE SOAK TEST (task 127): made-up price lists in fifty layouts, read through the queue by column map, one process, one
 * store. It checks every stored price against what was written, and prints time and memory as it goes. No model.
 *
 *   npx tsx eval/make/soak.mts [files]     (1000 unless given)
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { cpus, platform, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { openReader, standInModel } from "../../src/index";
import { runQueue } from "../../src/queue";
import { parseSchema } from "../../src/schema";

const FILES = Number(process.argv[2]) || 1000;
const LAYOUTS = 50;
const ROWS = 20;
const dir = mkdtempSync(join(tmpdir(), "reader-soak-"));
const spec = {
  name: "soak",
  row: "one item",
  key: ["sku"],
  fields: [
    { name: "sku", type: "text" },
    { name: "price", type: "number", units: ["usd_per_each"] },
    { name: "stocked", type: "boolean" },
  ],
};
const schema = join(dir, "soak.json");
writeFileSync(schema, JSON.stringify(spec));
const SEPS = [",", ";", "|", "\t", ","];
const layout = (k: number) => {
  const sep = SEPS[k % SEPS.length];
  const heads = {
    sku: `Code ${"ABCDEFGHIJ"[k % 10]}${Math.floor(k / 10)}`,
    price: `Net ${k}`,
    stocked: `Held ${k}`,
    other: `Note ${k}`,
  };
  const order = (
    [
      ["sku", "price", "stocked", "other"],
      ["other", "sku", "stocked", "price"],
      ["price", "other", "sku", "stocked"],
    ] as const
  )[k % 3];
  const map = join(dir, `map-${k}.json`);
  writeFileSync(
    map,
    JSON.stringify({
      schema: "soak",
      separator: sep,
      reportDate: "2026-11-01",
      columns: {
        sku: heads.sku,
        price: { heading: heads.price, unit: "usd_per_each" },
        stocked: { heading: heads.stocked, yes: ["Y"], no: ["N"] },
      },
    }),
  );
  return { sep, heads, order, map };
};
const layouts = Array.from({ length: LAYOUTS }, (_, k) => layout(k));
const reader = await openReader({ dataDir: join(dir, "data"), model: standInModel() });
const want = new Map<string, number>();
for (let i = 0; i < FILES; i++) {
  const L = layouts[i % LAYOUTS];
  const lines = [`Made-up supplier ${i}`, L.order.map((c) => L.heads[c]).join(L.sep)];
  for (let r = 0; r < ROWS; r++) {
    const sku = `S-${i}-${r}`,
      price = ((i * 31 + r * 7) % 100_000) / 100;
    want.set(sku, price);
    const cell = { sku, price: price.toFixed(2), stocked: r % 2 ? "Y" : "N", other: `note ${r}` };
    lines.push(L.order.map((c) => cell[c]).join(L.sep));
  }
  const path = join(dir, `f-${i}.csv`);
  writeFileSync(path, `${lines.join("\n")}\n`);
  reader.store.enqueue({ path, schema, map: L.map });
}
const mb = () => Math.round(process.memoryUsage().rss / 1e6);
let n = 0,
  peak = 0,
  mark = Date.now();
const t0 = Date.now();
console.log(
  `${FILES} files, ${LAYOUTS} layouts, ${ROWS} rows each. ${platform()}, ${cpus()[0].model}, ${Math.round(totalmem() / 1e9)} GB, Node ${process.version}.`,
);
const r = await runQueue(reader, {
  onItem: (item, said, ok) => {
    if (!ok) console.log(`failed: ${item.path}: ${said}`);
    n++;
    peak = Math.max(peak, mb());
    if (n % Math.ceil(FILES / 10) === 0) {
      console.log(
        `${n} read; last ${Math.ceil(FILES / 10)} took ${((Date.now() - mark) / 1000).toFixed(1)} s; ${mb()} MB`,
      );
      mark = Date.now();
    }
  },
});
const total = (Date.now() - t0) / 1000;
const rows = reader.rows(parseSchema(spec));
const wrong = rows.filter((x) => want.get(String(x.sku)) !== x.price).length;
console.log(
  `${r.done} done, ${r.failed} failed. ${rows.length} of ${want.size} rows; ${wrong} wrong prices. ${total.toFixed(1)} s in all, peak ${peak} MB.`,
);
reader.close();
process.exit(r.failed || wrong || rows.length !== want.size ? 1 : 0);
