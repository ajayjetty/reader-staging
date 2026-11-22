/**
 * THE THIRTY MADE-UP DOCUMENTS OF THE GOLDEN SET: ten invoices, ten inspection sheets, ten price lists, each in a layout of its
 * own. Every company, person, item and figure is invented. Run: npm run golden
 */
import type { Column, Format, Held, Item, Spec } from "./engine";

/** 0 for the golden documents; 1 for their twins: the same layouts with other data, made to measure the layout fingerprint. */
let SHIFT = 0;

const money = (v: string | number | boolean) => `$${Number(v).toFixed(2)}`;
const plain2 = (v: string | number | boolean) => Number(v).toFixed(2);
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const longDay = (v: string | number | boolean) => {
  const [y, m, d] = String(v).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const shortDay = (v: string | number | boolean) => {
  const [y, m, d] = String(v).split("-").map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
};
const pct = (v: string | number | boolean) => `${v}%`;
const cap = (v: string | number | boolean) => String(v)[0].toUpperCase() + String(v).slice(1);
const passFail = (v: string | number | boolean) => (v ? "PASS" : "FAIL");
const tick = (v: string | number | boolean) => (v ? "Y" : "N");
const trueFalse = (v: string | number | boolean) => (v ? "true" : "false");

// ---------------------------------------------------------------- invoices (schema: invoice_lines)
const VENDORS = [
  "Vantrell Tooling",
  "Sedgeby Print Works",
  "Orlowe Freight",
  "Thistlecombe Labs",
  "Marrowgate Site Services",
];
const LINES: Array<[string, number, number, number]> = [
  ["Carbide end mill 8 mm", 12, 14.5, 20],
  ["Collet set ER25", 2, 86, 20],
  ["Coolant concentrate 20 L", 3, 61.25, 20],
  ["Delivery, pallet", 1, 45, 0],
  ["Business cards, 500", 4, 22, 5],
  ["A2 poster print", 40, 3.1, 5],
  ["Site survey, half day", 1, 380, 20],
  ["Calibration certificate", 6, 35, 20],
  ["Cable ties, bag of 100", 15, 2.4, 20],
  ["Safety signage kit", 2, 129.99, 20],
  ["Lab consumables pack", 8, 17.75, 0],
  ["Return freight", 1, 60, 0],
];
const DAY_MAP = new Map<unknown, Record<string, unknown>>([
  [longDay, { dateFormat: "D MMMM YYYY" }],
  [shortDay, { dateFormat: "MMM D, YYYY" }],
]);
const YES_NO = new Map<unknown, Record<string, unknown>>([
  [passFail, { yes: ["PASS"], no: ["FAIL"] }],
  [tick, { yes: ["Y"], no: ["N"] }],
  [trueFalse, { yes: ["true"], no: ["false"] }],
]);

type Inv = {
  n: number;
  format: Format;
  layout: string;
  day: (v: string | number | boolean) => string;
  cols: Array<"line" | "desc" | "qty" | "price" | "total" | "tax">;
  heads?: Partial<Record<string, string>>;
  price?: Column["as"];
  opts?: Spec["opts"];
  twist?: (items: Item[]) => void;
  take?: number;
};
const invoice = (a: Inv): Spec => {
  const first = (a.n * 3 + SHIFT * 5) % LINES.length,
    take = (a.take ?? 4) + SHIFT;
  const items: Item[] = Array.from({ length: take }, (_, i) => {
    const [d, q, p, t] = LINES[(first + i) % LINES.length];
    return {
      line_number: i + 1,
      description: d,
      quantity: q,
      unit_price: p,
      line_total: Math.round(q * p * 100) / 100,
      tax_rate: t,
    };
  });
  a.twist?.(items);
  const col: Record<string, Column> = {
    line: { head: a.heads?.line ?? "#", field: "line_number" },
    desc: { head: a.heads?.desc ?? "Description", field: "description" },
    qty: { head: a.heads?.qty ?? "Qty", field: "quantity" },
    price: { head: a.heads?.price ?? "Unit price", field: "unit_price", as: a.price ?? money },
    total: { head: a.heads?.total ?? "Amount", field: "line_total", as: a.price ?? money },
    tax: { head: a.heads?.tax ?? "Tax", field: "tax_rate", as: pct },
  };
  const id = `inv-${String(a.n).padStart(2, "0")}`,
    day = `2026-${String(((a.n * 2) % 9) + 1).padStart(2, "0")}-${String(a.n + 9).padStart(2, "0")}`,
    due = `2026-${String(((a.n * 2) % 9) + 2).padStart(2, "0")}-${String(a.n + 9).padStart(2, "0")}`;
  return {
    id,
    schema: "invoice_lines",
    layout: a.layout,
    format: a.format,
    title: [`${VENDORS[a.n % VENDORS.length]}`, "Invoice"],
    shared: [
      {
        label: a.heads?.number ?? "Invoice number",
        field: "invoice_number",
        value: `INV-${4100 + a.n * 7 + SHIFT * 313}`,
      },
      { label: "Vendor", field: "vendor", value: VENDORS[a.n % VENDORS.length] },
      { label: a.heads?.date ?? "Invoice date", field: "invoice_date", value: day, as: a.day, map: DAY_MAP.get(a.day) },
      ...(a.n % 3 === 0
        ? []
        : [{ label: "Payment due", field: "due_date", value: due as Held, as: a.day, map: DAY_MAP.get(a.day) }]),
    ],
    columns: a.cols.map((c) => col[c]),
    items,
    counted: a.cols.includes("line") ? undefined : "line_number",
    opts: a.opts,
  };
};
const INVOICES = (): Spec[] => [
  invoice({
    n: 1,
    format: "pdf-table",
    layout: "invoice-classic",
    day: longDay,
    cols: ["qty", "desc", "price", "total"],
    opts: { foot: "Thank you for your order." },
  }),
  invoice({
    n: 2,
    format: "pdf-table",
    layout: "invoice-numbered-tax",
    day: shortDay,
    cols: ["line", "desc", "qty", "price", "tax", "total"],
    heads: { line: "Line", total: "Line total", tax: "VAT" },
  }),
  invoice({
    n: 3,
    format: "pdf-blocks",
    layout: "invoice-blocks",
    day: longDay,
    cols: ["desc", "qty", "price", "total"],
    heads: { desc: "Item", qty: "Quantity", price: "Each", total: "Total" },
  }),
  invoice({
    n: 4,
    format: "xlsx",
    layout: "invoice-sheet-totals",
    day: String,
    cols: ["desc", "qty", "price", "total"],
    price: plain2,
    opts: { padRows: 2, noise: [{ after: 3, text: "Subtotal 4 lines" }], foot: "Total due on receipt" },
  }),
  invoice({
    n: 5,
    format: "csv",
    layout: "invoice-semicolon",
    day: String,
    cols: ["line", "desc", "qty", "price", "total"],
    price: plain2,
    opts: { sep: ";" },
    heads: { line: "pos", desc: "text", qty: "menge", price: "preis", total: "summe" },
  }),
  invoice({
    n: 6,
    format: "txt",
    layout: "invoice-fixed-width",
    day: shortDay,
    cols: ["qty", "desc", "price", "total"],
    take: 5,
  }),
  invoice({
    n: 7,
    format: "pdf-table",
    layout: "invoice-two-pages",
    day: longDay,
    cols: ["line", "desc", "qty", "price", "total"],
    take: 9,
    opts: { perPage: 5, foot: "Invoice continues." },
  }),
  invoice({
    n: 8,
    format: "xlsx",
    layout: "invoice-no-headings",
    day: String,
    cols: ["desc", "qty", "price", "total"],
    price: plain2,
    opts: { noHeadings: true },
  }),
  invoice({
    n: 9,
    format: "pdf-table",
    layout: "invoice-discount-lines",
    day: shortDay,
    cols: ["desc", "qty", "price", "total"],
    take: 5,
    opts: {
      noise: [
        { after: 1, text: "Less trade discount of 5% on the two lines above" },
        { after: 4, text: "Carriage included" },
      ],
    },
  }),
  invoice({
    n: 10,
    format: "csv",
    layout: "invoice-words-for-amounts",
    day: String,
    cols: ["line", "desc", "qty", "price", "total"],
    price: plain2,
    twist: (items) => {
      items[1].line_total = { printed: "see contract" };
      items[2].quantity = null;
      items[2].unit_price = { printed: "per quote Q-88" };
    },
  }),
];

// ---------------------------------------------------------------- inspection sheets (schema: equipment_readings)
const READINGS: Array<[string, string, number, number | null, number | null, boolean, string]> = [
  ["P-101", "Discharge pressure (bar)", 6.2, 5.5, 7.5, true, "Pump room A"],
  ["P-101", "Motor current (A)", 41.5, null, 48, true, "Pump room A"],
  ["P-102", "Discharge pressure (bar)", 4.9, 5.5, 7.5, false, "Pump room A"],
  ["V-220", "Seat leakage (ml/min)", 0.4, null, 1, true, "Line 2"],
  ["HX-07", "Outlet temperature (C)", 71, 60, 80, true, "Boiler house"],
  ["HX-07", "Pressure drop (kPa)", 38, null, 35, false, "Boiler house"],
  ["FAN-3", "Vibration (mm/s)", 2.8, null, 4.5, true, "Roof"],
  ["TK-12", "Level (%)", 64, 20, 90, true, "Tank farm"],
  ["TK-12", "Wall thickness (mm)", 7.6, 6, null, true, "Tank farm"],
  ["CMP-1", "Oil temperature (C)", 88, null, 85, false, "Compressor bay"],
];
type Eq = {
  n: number;
  format: Format;
  layout: string;
  day: Column["as"];
  pass: Column["as"];
  cols: string[];
  heads?: Record<string, string>;
  opts?: Spec["opts"];
  twist?: (items: Item[]) => void;
  take?: number;
  sharedDay?: boolean;
};
const sheet = (a: Eq): Spec => {
  const take = (a.take ?? 6) + SHIFT,
    first = (a.n * 2 + SHIFT * 3) % READINGS.length;
  const day = `2026-${String((a.n % 9) + 2).padStart(2, "0")}-${String(a.n * 2 + 3).padStart(2, "0")}`;
  const items: Item[] = Array.from({ length: take }, (_, i) => {
    const [id, m, r, lo, hi, ok, loc] = READINGS[(first + i) % READINGS.length];
    return {
      equipment_id: id,
      measure: m,
      read_on: day,
      reading: r,
      limit_low: lo,
      limit_high: hi,
      passed: ok,
      location: loc,
    };
  });
  a.twist?.(items);
  const col: Record<string, Column> = {
    id: { head: a.heads?.id ?? "Tag", field: "equipment_id" },
    measure: { head: a.heads?.measure ?? "Measure", field: "measure" },
    day: { head: "Date", field: "read_on", as: a.day, map: DAY_MAP.get(a.day) },
    reading: { head: a.heads?.reading ?? "Reading", field: "reading" },
    low: { head: a.heads?.low ?? "Min", field: "limit_low" },
    high: { head: a.heads?.high ?? "Max", field: "limit_high" },
    passed: { head: a.heads?.passed ?? "Result", field: "passed", as: a.pass, map: YES_NO.get(a.pass) },
    location: { head: "Location", field: "location" },
  };
  const inspector = `inspector${a.n}@example.com`;
  return {
    id: `eq-${String(a.n).padStart(2, "0")}`,
    schema: "equipment_readings",
    layout: a.layout,
    format: a.format,
    title: ["Marrowgate Site Services", "Inspection record"],
    shared: [
      { label: "Inspector", field: "inspector_email", value: inspector },
      ...(a.sharedDay
        ? [{ label: "Inspected on", field: "read_on", value: day as Held, as: a.day, map: DAY_MAP.get(a.day) }]
        : []),
    ],
    columns: a.cols.filter((c) => !(a.sharedDay && c === "day")).map((c) => col[c]),
    items,
    opts: a.opts,
  };
};
const SHEETS = (): Spec[] => [
  sheet({
    n: 1,
    format: "pdf-table",
    layout: "inspection-table",
    day: String,
    pass: passFail,
    cols: ["id", "measure", "day", "reading", "low", "high", "passed"],
    opts: { blank: "-" },
  }),
  sheet({
    n: 2,
    format: "xlsx",
    layout: "inspection-sheet-by-location",
    day: String,
    pass: tick,
    cols: ["id", "measure", "reading", "low", "high", "passed"],
    sharedDay: true,
    opts: {
      sections: [
        { before: 0, text: "MORNING ROUND" },
        { before: 3, text: "AFTERNOON ROUND" },
      ],
    },
  }),
  sheet({
    n: 3,
    format: "pdf-blocks",
    layout: "inspection-cards",
    day: longDay,
    pass: passFail,
    cols: ["id", "location", "measure", "reading", "low", "high", "passed", "day"],
    take: 5,
  }),
  sheet({
    n: 4,
    format: "csv",
    layout: "inspection-csv",
    day: String,
    pass: trueFalse,
    cols: ["id", "measure", "day", "reading", "low", "high", "passed", "location"],
    heads: { id: "equipment", reading: "value", low: "lo", high: "hi", passed: "ok" },
  }),
  sheet({
    n: 5,
    format: "txt",
    layout: "inspection-fixed-width",
    day: shortDay,
    pass: passFail,
    cols: ["id", "measure", "reading", "high", "passed"],
    sharedDay: true,
    opts: { blank: "n/a" },
  }),
  sheet({
    n: 6,
    format: "pdf-table",
    layout: "inspection-two-pages",
    day: String,
    pass: passFail,
    cols: ["id", "measure", "reading", "low", "high", "passed", "location"],
    sharedDay: true,
    take: 10,
    opts: { perPage: 6, blank: "-", foot: "Marrowgate inspection record." },
  }),
  sheet({
    n: 7,
    format: "xlsx",
    layout: "inspection-sheet-notes",
    day: String,
    pass: tick,
    cols: ["id", "measure", "day", "reading", "low", "high", "passed"],
    opts: {
      padRows: 3,
      noise: [{ after: 2, text: "Recheck after maintenance window" }],
      foot: "Readings taken at normal load.",
    },
  }),
  sheet({
    n: 8,
    format: "csv",
    layout: "inspection-tabs",
    day: String,
    pass: passFail,
    cols: ["day", "id", "measure", "reading", "passed"],
    opts: { sep: "\t" },
  }),
  sheet({
    n: 9,
    format: "pdf-table",
    layout: "inspection-limits-as-words",
    day: shortDay,
    pass: passFail,
    cols: ["id", "measure", "day", "reading", "low", "high", "passed"],
    twist: (items) => {
      items[0].limit_high = { printed: "see data sheet" };
      items[2].reading = { printed: "gauge fogged" };
      items[2].passed = null;
    },
    opts: { blank: "-" },
  }),
  sheet({
    n: 10,
    format: "xlsx",
    layout: "inspection-no-headings",
    day: String,
    pass: tick,
    cols: ["id", "measure", "day", "reading", "passed"],
    opts: { noHeadings: true },
  }),
];

// ---------------------------------------------------------------- price lists (schema: price_list)
const GOODS: Array<[string, string, string, number, number, number, number, boolean]> = [
  ["TL-300", "Ring spanner 13 mm", "tool", 1, 6.4, 0.2, 4, true],
  ["TL-301", "Ring spanner 17 mm", "tool", 1, 8.15, 0.3, 4, true],
  ["FS-110", "Coach screw M10 x 80", "fastener", 50, 0.44, 2.1, 6, true],
  ["FS-111", "Coach screw M12 x 100", "fastener", 25, 0.71, 2.6, 6, false],
  ["FT-020", "Push-fit elbow 22 mm", "fitting", 10, 3.05, 0.5, 10, true],
  ["FT-021", "Push-fit tee 22 mm", "fitting", 10, 4.2, 0.7, 10, true],
  ["FT-022", "Isolating valve 15 mm", "fitting", 5, 5.6, 0.6, 14, false],
  ["TL-302", "Pipe wrench 250 mm", "tool", 1, 19.9, 1.1, 4, true],
  ["FS-112", "Penny washer M10", "fastener", 200, 0.05, 1.3, 6, true],
];
type Pl = {
  n: number;
  format: Format;
  layout: string;
  cols: string[];
  heads?: Record<string, string>;
  opts?: Spec["opts"];
  twist?: (items: Item[]) => void;
  take?: number;
  lbs?: boolean;
  weeks?: boolean;
  stock?: Column["as"];
  price?: Column["as"];
  cat?: Column["as"];
};
const list = (a: Pl): Spec => {
  const take = (a.take ?? 6) + SHIFT,
    first = (a.n + SHIFT * 4) % GOODS.length;
  const items: Item[] = Array.from({ length: take }, (_, i) => {
    const [sku, d, c, pack, price, kg, days, stock] = GOODS[(first + i) % GOODS.length];
    return {
      sku: `${sku}${a.n > 5 ? "B" : ""}`,
      description: d,
      category: c,
      pack_size: pack,
      unit_price: Math.round(price * (100 + a.n)) / 100,
      weight: a.lbs ? Math.round(kg * 22) / 10 : kg,
      lead_time: a.weeks ? Math.max(1, Math.round(days / 7)) : days,
      in_stock: stock,
    };
  });
  a.twist?.(items);
  const col: Record<string, Column> = {
    sku: { head: a.heads?.sku ?? "SKU", field: "sku" },
    desc: { head: a.heads?.desc ?? "Description", field: "description" },
    cat: { head: "Category", field: "category", as: a.cat ?? cap },
    pack: { head: a.heads?.pack ?? "Pack", field: "pack_size" },
    price: {
      head: a.heads?.price ?? "Price each (USD)",
      field: "unit_price",
      as: a.price ?? money,
      map: { unit: "usd_per_each" },
    },
    weight: {
      head: a.lbs ? "Weight (lb)" : "Weight (kg)",
      field: "weight",
      printedUnit: a.lbs ? "lbs" : "kg",
      as: (v) => `${v} ${a.lbs ? "lb" : "kg"}`,
      map: { unitWords: { kg: "kg", lb: "lbs" } },
    },
    lead: {
      head: "Lead time",
      field: "lead_time",
      printedUnit: a.weeks ? "weeks" : "days",
      as: (v) => `${v} ${a.weeks ? (v === 1 ? "week" : "weeks") : "days"}`,
      map: { unitWords: { days: "days", day: "days", weeks: "weeks", week: "weeks" } },
    },
    stock: {
      head: a.heads?.stock ?? "In stock",
      field: "in_stock",
      as: a.stock,
      map: a.stock ? YES_NO.get(a.stock) : undefined,
    },
  };
  return {
    id: `pl-${String(a.n).padStart(2, "0")}`,
    schema: "price_list",
    layout: a.layout,
    format: a.format,
    title: [
      "Thistlecombe Trade Supply",
      `Price list ${a.n}, effective 2026-${String((a.n % 9) + 1).padStart(2, "0")}-01`,
    ],
    columns: a.cols.map((c) => col[c]),
    items,
    opts: a.opts,
  };
};
const LISTS = (): Spec[] => [
  list({
    n: 1,
    format: "pdf-table",
    layout: "list-table",
    cols: ["sku", "desc", "cat", "pack", "price", "weight", "lead", "stock"],
  }),
  list({
    n: 2,
    format: "xlsx",
    layout: "list-sheet-sections",
    cols: ["sku", "desc", "pack", "price", "weight", "stock"],
    price: String,
    stock: tick,
    opts: {
      sections: [
        { before: 0, text: "RANGE A" },
        { before: 3, text: "RANGE B" },
      ],
      noise: [
        { after: 2, text: "Section count: 3" },
        { after: 5, text: "Section count: 3" },
      ],
    },
  }),
  list({
    n: 3,
    format: "csv",
    layout: "list-csv",
    cols: ["sku", "desc", "cat", "pack", "price", "lead"],
    price: String,
    cat: String,
    heads: { sku: "item_code", desc: "item_name", pack: "per_pack", price: "usd_each" },
  }),
  list({
    n: 4,
    format: "pdf-blocks",
    layout: "list-cards-pounds-weeks",
    cols: ["sku", "desc", "price", "weight", "lead", "stock"],
    lbs: true,
    weeks: true,
    take: 5,
  }),
  list({ n: 5, format: "txt", layout: "list-fixed-width", cols: ["sku", "desc", "pack", "price", "stock"] }),
  list({
    n: 6,
    format: "pdf-table",
    layout: "list-two-pages",
    cols: ["sku", "desc", "cat", "price", "weight", "lead"],
    take: 9,
    opts: { perPage: 5, foot: "Thistlecombe Trade Supply price list." },
  }),
  list({
    n: 7,
    format: "xlsx",
    layout: "list-sheet-pounds",
    cols: ["sku", "desc", "pack", "price", "weight", "lead", "stock"],
    lbs: true,
    stock: tick,
    opts: { padRows: 2 },
  }),
  list({
    n: 8,
    format: "txt",
    layout: "list-no-headings",
    cols: ["sku", "desc", "price", "stock"],
    price: String,
    stock: tick,
    opts: { noHeadings: true },
  }),
  list({
    n: 9,
    format: "pdf-table",
    layout: "list-words-for-prices",
    cols: ["sku", "desc", "pack", "price", "lead", "stock"],
    twist: (items) => {
      items[1].unit_price = { printed: "POA" };
      items[3].unit_price = { printed: "discontinued" };
      items[3].lead_time = null;
      items[4].in_stock = null;
    },
    opts: { blank: "-" },
  }),
  list({
    n: 10,
    format: "csv",
    layout: "list-pipes",
    cols: ["sku", "desc", "cat", "pack", "price", "weight", "lead", "stock"],
    weeks: true,
    price: String,
    opts: { sep: "|" },
  }),
];

const all = (): Spec[] => [...INVOICES(), ...SHEETS(), ...LISTS()];
export const SPECS: Spec[] = all();
SHIFT = 1;
/** The same thirty layouts with other items, other numbers and one more row each. Never part of the golden set. */
export const TWINS: Spec[] = all().map((s) => ({ ...s, id: `${s.id}-twin` }));
SHIFT = 0;
