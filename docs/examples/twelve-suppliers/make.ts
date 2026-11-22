/**
 * TWELVE SUPPLIERS, TWELVE SPREADSHEETS, ONE TABLE: the files of this worked example, made by code. Each supplier lays its
 * list out in its own way: other headings, another order, pounds or kilograms, days or weeks, a sheet or a CSV or a text
 * file, a date of its own. They sell overlapping items, so the same item code turns up in several lists at several prices.
 * Every supplier, item and figure is invented.
 */
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeCase, mapOf, type Column, type Format, type Item, type Spec } from "../../../eval/make/engine";

export const HERE = dirname(fileURLToPath(import.meta.url));

/** The trade's shared item codes: what makes two suppliers' rows the same row. */
const CATALOGUE: Array<[string, string, string, number, number, number]> = [
  ["IC-1001", "Hex bolt M8 x 40, zinc", "fastener", 100, 0.3, 1.9],
  ["IC-1002", "Hex bolt M10 x 50, zinc", "fastener", 50, 0.41, 2.2],
  ["IC-1003", "Flat washer M8", "fastener", 500, 0.03, 1.1],
  ["IC-1004", "Lock nut M8, nylon insert", "fastener", 200, 0.07, 1.4],
  ["IC-1005", "Coach screw M10 x 80", "fastener", 50, 0.44, 2.1],
  ["IC-2001", "Brass elbow 15 mm", "fitting", 10, 2.85, 0.6],
  ["IC-2002", "Brass tee 15 mm", "fitting", 10, 3.4, 0.8],
  ["IC-2003", "Isolating valve 15 mm", "fitting", 5, 5.6, 0.6],
  ["IC-2004", "Push-fit elbow 22 mm", "fitting", 10, 3.05, 0.5],
  ["IC-3001", "Torque wrench 40 to 200 Nm", "tool", 1, 64, 1.8],
  ["IC-3002", "Pipe cutter 3 to 32 mm", "tool", 1, 18.75, 0.5],
  ["IC-3003", "Ring spanner 13 mm", "tool", 1, 6.4, 0.2],
  ["IC-3004", "Thread gauge set, metric", "tool", 1, 12.5, 0.4],
  ["IC-3005", "Deburring tool", "tool", 1, 7.2, 0.2],
];

const money = (v: string | number | boolean) => `$${Number(v).toFixed(2)}`;
const cap = (v: string | number | boolean) => String(v)[0].toUpperCase() + String(v).slice(1);
const DAYS = { unitWords: { days: "days", day: "days", weeks: "weeks", week: "weeks" } };
const YN = { yes: ["Y"], no: ["N"] };

type Supplier = {
  name: string;
  day: string;
  format: Format;
  first: number;
  take: number;
  factor: number;
  lbs?: boolean;
  weeks?: boolean;
  cols: string[];
  heads: Record<string, string>;
  tick?: boolean;
  opts?: Spec["opts"];
  twist?: (items: Item[]) => void;
};
const SUPPLIERS: Supplier[] = [
  {
    name: "Brindlewick Supply",
    day: "2026-09-01",
    format: "xlsx",
    first: 0,
    take: 6,
    factor: 1,
    cols: ["sku", "desc", "cat", "pack", "price", "weight", "lead", "stock"],
    heads: {},
  },
  {
    name: "Quorrin Hardware",
    day: "2026-09-15",
    format: "xlsx",
    first: 2,
    take: 6,
    factor: 1.04,
    lbs: true,
    tick: true,
    cols: ["sku", "desc", "pack", "price", "weight", "stock"],
    heads: { sku: "Item No.", desc: "Item", pack: "Qty/Pack", price: "Net $", stock: "Avail?" },
    opts: { padRows: 2 },
  },
  {
    name: "Pellham-Voss Fittings",
    day: "2026-09-20",
    format: "csv",
    first: 5,
    take: 5,
    factor: 0.97,
    weeks: true,
    cols: ["sku", "desc", "cat", "price", "lead"],
    heads: { sku: "code", desc: "name", price: "usd_each", lead: "delivery" },
  },
  {
    name: "Thistlecombe Trade Supply",
    day: "2026-10-01",
    format: "txt",
    first: 8,
    take: 5,
    factor: 1.02,
    cols: ["sku", "desc", "pack", "price", "stock"],
    heads: {},
  },
  {
    name: "Harrowfield Trade Counter",
    day: "2026-10-01",
    format: "xlsx",
    first: 0,
    take: 5,
    factor: 1.08,
    tick: true,
    cols: ["desc", "sku", "price", "stock"],
    heads: { desc: "What", sku: "Our ref", price: "Each" },
    twist: (items) => {
      items[2].unit_price = { printed: "Call for quote" };
    },
  },
  {
    name: "Kestrel Door Furniture",
    day: "2026-10-08",
    format: "csv",
    first: 9,
    take: 5,
    factor: 0.95,
    cols: ["sku", "desc", "pack", "price", "weight"],
    heads: { sku: "part_no", desc: "part", pack: "per_box", price: "trade_price" },
    opts: { sep: ";" },
  },
  {
    name: "Vantrell Tooling",
    day: "2026-10-12",
    format: "xlsx",
    first: 9,
    take: 5,
    factor: 1.1,
    weeks: true,
    cols: ["sku", "desc", "price", "lead", "stock"],
    heads: { price: "List price" },
    opts: { foot: "Prices exclude carriage." },
  },
  {
    name: "Sedgeby Fixings",
    day: "2026-10-15",
    format: "csv",
    first: 0,
    take: 5,
    factor: 0.92,
    cols: ["sku", "desc", "pack", "price"],
    heads: {},
    twist: (items) => {
      items[4].unit_price = null;
    },
  },
  {
    name: "Orlowe Industrial",
    day: "2026-10-15",
    format: "xlsx",
    first: 3,
    take: 6,
    factor: 1.01,
    lbs: true,
    cols: ["sku", "desc", "cat", "price", "weight", "lead"],
    heads: { cat: "Family" },
    opts: { sections: [{ before: 0, text: "CURRENT RANGE" }] },
  },
  {
    name: "Marrowgate Site Services",
    day: "2026-10-20",
    format: "txt",
    first: 5,
    take: 5,
    factor: 1.06,
    cols: ["sku", "desc", "price", "lead"],
    heads: {},
  },
  {
    name: "Pindlewood Fixings",
    day: "2026-10-28",
    format: "csv",
    first: 0,
    take: 4,
    factor: 0.9,
    cols: ["sku", "desc", "price", "stock"],
    heads: { stock: "in_stock" },
    opts: { sep: "|" },
  },
  {
    name: "Garrowby Supply",
    day: "2026-11-02",
    format: "xlsx",
    first: 6,
    take: 7,
    factor: 1.03,
    tick: true,
    cols: ["sku", "desc", "cat", "pack", "price", "stock"],
    heads: {},
    twist: (items) => {
      items[1].in_stock = null;
    },
  },
];

function specOf(s: Supplier, i: number): Spec {
  const items: Item[] = Array.from({ length: s.take }, (_, k) => {
    const [sku, d, c, pack, price, kg] = CATALOGUE[(s.first + k) % CATALOGUE.length];
    return {
      sku,
      description: d,
      category: c,
      pack_size: pack,
      unit_price: Math.round(price * s.factor * 100) / 100,
      weight: s.lbs ? Math.round(kg * 22) / 10 : kg,
      lead_time: s.weeks ? 1 + ((i + k) % 3) : 3 + ((i + k) % 5),
      in_stock: (i + k) % 4 !== 0,
    };
  });
  s.twist?.(items);
  const col: Record<string, Column> = {
    sku: { head: s.heads.sku ?? "Item code", field: "sku" },
    desc: { head: s.heads.desc ?? "Description", field: "description" },
    cat: { head: s.heads.cat ?? "Category", field: "category", as: cap },
    pack: { head: s.heads.pack ?? "Pack", field: "pack_size" },
    price: {
      head: s.heads.price ?? "Price each (USD)",
      field: "unit_price",
      as: s.format === "csv" ? (v) => String(v) : money,
      map: { unit: "usd_per_each" },
    },
    weight: { head: s.lbs ? "Weight (lb)" : "Weight (kg)", field: "weight", printedUnit: s.lbs ? "lbs" : "kg" },
    lead: {
      head: s.heads.lead ?? "Lead time",
      field: "lead_time",
      printedUnit: s.weeks ? "weeks" : "days",
      as: (v) => `${v} ${s.weeks ? (v === 1 ? "week" : "weeks") : "days"}`,
      map: DAYS,
    },
    stock: {
      head: s.heads.stock ?? "In stock",
      field: "in_stock",
      as: s.tick ? (v) => (v ? "Y" : "N") : undefined,
      map: s.tick ? YN : { yes: ["Yes"], no: ["No"] },
    },
  };
  return {
    id: `${String(i + 1).padStart(2, "0")}`,
    schema: "price_list",
    layout: s.name.toLowerCase().replace(/[^a-z]+/g, "-"),
    format: s.format,
    title: [s.name, `Price list, effective ${s.day}`],
    columns: s.cols.map((c) => col[c]),
    items,
    opts: s.opts,
  };
}

/** The twelve files and, beside each, the column map a person would write for it and the date its title states. */
export async function makeAll(
  dir = join(HERE, "files"),
  force = false,
): Promise<Array<{ supplier: string; file: string; map: Record<string, unknown> }>> {
  mkdirSync(dir, { recursive: true });
  const out: Array<{ supplier: string; file: string; map: Record<string, unknown> }> = [];
  for (let i = 0; i < SUPPLIERS.length; i++) {
    const s = SUPPLIERS[i],
      spec = specOf(s, i);
    const made = await makeCase(dir, spec, force || !existsSync(join(dir, `${spec.id}-${spec.layout}`)));
    if (made.notFound.length) throw new Error(`${s.name}: not on the page: ${made.notFound.join(", ")}`);
    // The date is in the title in words a person reads; a map cannot find it, so the person writes it in the map.
    const map = { ...mapOf(spec)!, reportDate: s.day };
    writeFileSync(join(made.dir, "map.json"), JSON.stringify(map, null, 1) + "\n");
    out.push({ supplier: s.name, file: made.file, map });
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  makeAll(undefined, process.argv.includes("--force")).then((x) => console.log(`${x.length} files made`));
