/**
 * THE ANSWER KEYS OF THE EXAMPLE FILES: what a perfect read of each file stores, written from the same made-up data the files
 * are drawn from, so a key cannot drift from its file. Values are as stored (weights in kg, lead times in days). null is "not
 * stated"; {printed} is words printed where no typed value fits. Run: npm run examples (writes examples/keys/*.key.json).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AnswerKey, KeyValue } from "../src/score";
import { convertUnit } from "../src/units";
import { BRINDLEWICK, BRINDLEWICK_NOV, type PriceRow } from "./make";

const HERE = dirname(fileURLToPath(import.meta.url));
type KeyRow = Record<string, KeyValue>;
const to = (value: number, from: string, unit: string): number => {
  const c = convertUnit(value, from, unit);
  if ("why" in c) throw new Error(c.why);
  return c.value;
};
const CATEGORIES = ["fastener", "fitting", "tool", "other"];
const money = (x: string): KeyValue =>
  /^\$?[\d,.]+$/.test(x) ? Number(x.replace(/[$,]/g, "")) : x ? { printed: x } : null;
const days = (x: string): KeyValue => {
  const m = /^(\d+) (day|week)s?$/.exec(x);
  return m ? to(Number(m[1]), `${m[2]}s`, "days") : null;
};

/** A row of the PDF price list, as stored. */
const listRow = (r: PriceRow): KeyRow => {
  const w = /^([\d.]+) (kg|lb)$/.exec(r.weight);
  return {
    sku: r.sku,
    description: r.description,
    category: CATEGORIES.includes(r.category.toLowerCase()) ? r.category.toLowerCase() : { printed: r.category },
    pack_size: Number(r.pack),
    unit_price: money(r.price),
    weight: w ? to(Number(w[1]), w[2] === "lb" ? "lbs" : "kg", "kg") : null,
    lead_time: days(r.lead),
    in_stock: r.stock === "Yes",
  };
};
const sheetRow = (
  sku: string,
  description: string,
  category: string,
  pack: number,
  price: KeyValue,
  lbs: number,
  lead: KeyValue,
  stock: boolean | null,
): KeyRow => ({
  sku,
  description,
  category,
  pack_size: pack,
  unit_price: price,
  weight: to(lbs, "lbs", "kg"),
  lead_time: lead,
  in_stock: stock,
});
const quote = (sku: string, description: string, price: KeyValue, lead: KeyValue, more: KeyRow = {}): KeyRow => ({
  sku,
  description,
  category: null,
  pack_size: null,
  unit_price: price,
  weight: null,
  lead_time: lead,
  in_stock: null,
  ...more,
});

export const KEYS: AnswerKey[] = [
  { schema: "price_list", file: "1-price-list-brindlewick.pdf", rows: BRINDLEWICK.map(listRow) },
  {
    schema: "price_list",
    file: "2-stock-export-quorrin.xlsx",
    rows: [
      sheetRow("QH-0101", "Self-tapping screw 4.2 x 19", "fastener", 500, 0.021, 3.5, 2, true),
      sheetRow("QH-0102", "Self-tapping screw 4.8 x 25", "fastener", 500, 0.026, 4.4, 2, true),
      sheetRow("BW-1005", "Lock nut M8, nylon insert (resold)", "fastener", 200, 0.085, 3.1, 2, true),
      sheetRow("QH-0104", "Anchor bolt M12 x 110", "fastener", 25, { printed: "TBD" }, 9.8, 7, false),
      sheetRow("QH-0201", "Hose clamp 16 to 27 mm", "fitting", 50, 0.34, 2, 2, true),
      sheetRow("QH-0202", "Hose clamp 25 to 40 mm", "fitting", 50, 0.41, 2.6, null, true),
      sheetRow("QH-0301", "Rivet gun, hand", "tool", 1, 1204.5, 12, 21, false),
      sheetRow("QH-0302", "Nut driver set, 7 piece", "tool", 1, 15.9, 1.3, 2, null),
    ],
  },
  {
    schema: "price_list",
    file: "3-price-survey.pdf",
    rows: [
      quote("BW-1001", "Hex bolt M6 x 30, zinc", 0.2, 3),
      quote("BW-1003", "Hex bolt M10 x 50, stainless", 0.42, 5),
      quote("BW-1003", "Hex bolt M10 x 50, stainless", 0.39, 14),
      quote("BW-2001", "Brass elbow 15 mm", 2.85, 21),
      quote("BW-2001", "Brass elbow 15 mm", 2.85, 21),
      quote("BW-1005", "Lock nut M8, nylon insert", 0.09, 7, { pack_size: 200 }),
    ],
  },
  { schema: "price_list", file: "4-price-list-brindlewick-november.pdf", rows: BRINDLEWICK_NOV.map(listRow) },
  { schema: "price_list", file: "5-scanned-price-list.pdf", refused: true, rows: [] },
  // The half-scanned list: the two items on the page with text. The two on the scanned page cannot be read and are not in the key.
  {
    schema: "price_list",
    file: "6-half-scanned-price-list.pdf",
    rows: [
      {
        sku: "BW-5001",
        description: "Eye bolt M8",
        category: "fastener",
        pack_size: 50,
        unit_price: 0.55,
        weight: 1.2,
        lead_time: 3,
        in_stock: true,
      },
      {
        sku: "BW-5002",
        description: "Eye bolt M10",
        category: "fastener",
        pack_size: 50,
        unit_price: 0.78,
        weight: 1.9,
        lead_time: 3,
        in_stock: true,
      },
    ],
  },
  {
    schema: "price_list",
    file: "7-quote-merged-headers.xlsx",
    rows: [
      quote("PV-700", "Ball valve 15 mm", 6.4, 14, { pack_size: 5, weight: 1.1 }),
      quote("PV-701", "Ball valve 22 mm", 8.9, 14, { pack_size: 5, weight: 1.6 }),
      quote("PV-702", "Gate valve 28 mm", { printed: "on request" }, 28, { pack_size: 2, weight: 2.3 }),
      quote("PV-703", "Check valve 15 mm", 5.15, null, { pack_size: 5 }),
    ],
  },
  {
    schema: "price_list",
    file: "8-price-update.csv",
    rows: [
      quote("QH-0101", "Self-tapping screw 4.2 x 19", 0.024, null),
      quote("QH-0201", "Hose clamp 16 to 27 mm", 0.34, null),
      quote("QH-0303", 'Rivet set, "assorted"', 3.75, null),
      quote("QH-0304", "Hex key set", null, null),
    ],
  },
  { schema: "price_list", file: "9-old-excel.xls", refused: true, rows: [] },
];

export const keyText = (k: AnswerKey): string => `${JSON.stringify(k, null, 1)}\n`;
export const keyPath = (file: string, dir = join(HERE, "keys")): string => join(dir, `${file}.key.json`);

export function writeKeys(dir = join(HERE, "keys")): void {
  mkdirSync(dir, { recursive: true });
  for (const k of KEYS) writeFileSync(keyPath(k.file, dir), keyText(k));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeKeys();
  console.log(`${KEYS.length} keys written`);
}
