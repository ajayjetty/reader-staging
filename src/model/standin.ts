/**
 * THE STAND-IN MODEL: the model's part, played by code, so the demo and the tests run with no key and no network.
 *
 * It is NOT a general reader. It knows the layouts of the example files in examples/files and nothing else; for any other
 * file it says so in one sentence. Only the edge is replaced: the pages, the fingerprint, the parser cache, the check against
 * the schema, the page fallback, the save, the trust order and the conflict records all run as they do with the real model.
 *
 * To show the check at work, it also makes two slips a real model can make: it hands a category the schema does not list
 * as a value, and it leaves the survey's odd second page to the page read.
 */
import type { Model, SandboxFile } from "../extract";
import { NOT_STATED, PARSER_FILE, REPORT_FILE, ROWS_FILE } from "../handback";
import type { Page } from "../pages";
import { cellNumber, rowsOf } from "../rowCells";

export const STANDIN_NAME = "stand-in (no model)";
const ONLY =
  "The stand-in model only knows the example files in examples/files and the starter schema price_list. To read your own files, put your key in .env (ANTHROPIC_API_KEY) and run again.";

type V = { value: unknown; unit?: string | null; basis?: string | null; raw: string; page: number | null };
const none = (): V => ({ value: null, unit: null, basis: null, raw: NOT_STATED, page: null });
const words = (x: string | undefined, page: number): V =>
  x && x.trim() && x.trim() !== "-" ? { value: x.trim(), raw: x.trim(), page } : none();

/** "3 days", "1 week", "3 weeks": the figure and the unit as printed. */
function lead(x: string | undefined, page: number): V {
  const m = /^(\d+) (day|week)s?$/.exec((x ?? "").trim());
  return m
    ? { value: Number(m[1]), unit: `${m[2]}s`, raw: x!.trim(), page }
    : x && x.trim() && x.trim() !== "-"
      ? { value: null, raw: x.trim(), page }
      : none();
}
/** "$0.42", "0.085", "$1,204.50": a price each; words where a price goes keep their raw and no value. */
function price(x: string | undefined, basis: string | null, page: number): V {
  const t = (x ?? "").trim();
  if (!t || t === "-") return none();
  const n = cellNumber(t);
  return n == null
    ? { value: null, unit: null, basis, raw: t, page }
    : { value: n, unit: "usd_per_each", basis, raw: t, page };
}
const yesNo = (x: string | undefined, page: number): V => {
  const t = (x ?? "").trim().toLowerCase();
  return t === "yes" || t === "y"
    ? { value: true, raw: x!.trim(), page }
    : t === "no" || t === "n"
      ? { value: false, raw: x!.trim(), page }
      : none();
};
const CATEGORIES = ["fastener", "fitting", "tool", "other"];

/** LAYOUT 1: the PDF price list. One line per item; the last cells run together as the PDF's text gives them. */
function priceList(pages: Page[]) {
  const rows: unknown[] = [],
    unparsed: string[] = [],
    zero: number[] = [];
  const line =
    /^([A-Z]{2}-\d+) (.+) ([A-Z][a-z]+) (\d+) (\$[\d.,]+|Call for quote) ([\d.]+ (?:kg|lb)|-) (\d+ (?:days?|weeks?)|-) ?(Yes|No)$/;
  for (const p of pages) {
    let n = 0;
    for (const l of p.text.split("\n")) {
      if (!/^[A-Z]{2}-\d+ /.test(l)) continue;
      const m = line.exec(l.trim());
      if (!m) {
        unparsed.push(`page ${p.pageNo}: ${l}`);
        continue;
      }
      const w = /^([\d.]+) (kg|lb)$/.exec(m[6]);
      const cat = m[3].toLowerCase();
      rows.push({
        page: p.pageNo,
        sku: words(m[1], p.pageNo),
        description: words(m[2], p.pageNo),
        // The slip: a category the schema does not list, handed as a value. The check stores it as none with its raw.
        category: { value: cat, raw: m[3], page: p.pageNo },
        pack_size: { value: Number(m[4]), raw: m[4], page: p.pageNo },
        unit_price: price(m[5], "list", p.pageNo),
        weight: w ? { value: Number(w[1]), unit: w[2] === "lb" ? "lbs" : "kg", raw: m[6], page: p.pageNo } : none(),
        lead_time: lead(m[7], p.pageNo),
        in_stock: yesNo(m[8], p.pageNo),
        source: null,
        extras: {},
      });
      n++;
    }
    if (!n) zero.push(p.pageNo);
  }
  const all = pages.map((p) => p.text).join("\n");
  return {
    rows,
    unparsed,
    zero,
    stated: Number(/Items listed: (\d+)/.exec(all)?.[1] ?? NaN),
    date: /Effective (\d{4}-\d{2}-\d{2})/.exec(all)?.[1] ?? null,
  };
}

/** LAYOUT 2: the messy stock sheet. The headings are on a later row; section rows give the category; counts and notes are not rows. */
function stockSheet(pages: Page[]) {
  const rows: unknown[] = [],
    unparsed: string[] = [];
  const text = pages[0].text;
  let section: string | null = null;
  for (const l of text.split("\n")) {
    const c = l.split("\t").map((x) => x.trim());
    if (c.length === 1 && /^[A-Z]+$/.test(c[0])) {
      section = c[0];
      continue;
    }
    if (!/^[A-Z]{2}-\d+$/.test(c[0])) continue;
    const cat = section ? section.toLowerCase().replace(/s$/, "") : null;
    const wt = cellNumber(c[4]);
    rows.push({
      page: 1,
      sku: words(c[0], 1),
      description: words(c[1], 1),
      category: cat && CATEGORIES.includes(cat) ? { value: cat, raw: section, page: 1 } : none(),
      pack_size: cellNumber(c[2]) != null ? { value: cellNumber(c[2]), raw: c[2], page: 1 } : none(),
      unit_price: price(c[3], "net", 1),
      weight: wt != null ? { value: wt, unit: "lbs", raw: c[4], page: 1 } : none(),
      lead_time: lead(c[5], 1),
      in_stock: yesNo(c[6], 1),
      source: null,
      extras: c[7] ? { notes: { value: c[7], unit: null, basis: null, raw: c[7], page: 1 } } : {},
    });
  }
  const d = /As of (\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  return {
    rows,
    unparsed,
    zero: [] as number[],
    stated: Number(/Total items: (\d+)/.exec(text)?.[1] ?? NaN),
    date: d ? `${d[3]}-${d[1].padStart(2, "0")}-${d[2].padStart(2, "0")}` : null,
  };
}

/** LAYOUT 3: the survey. An item line, then one line per source that quoted it: one row per quote, credited to its source. */
function survey(pages: Page[]) {
  const rows: unknown[] = [],
    unparsed: string[] = [],
    zero: number[] = [];
  for (const p of pages) {
    let n = 0,
      item: { sku: string; name: string } | null = null;
    for (const l of p.text.split("\n")) {
      const i = /^Item ([A-Z]{2}-\d+): (.+)$/.exec(l.trim());
      if (i) {
        item = { sku: i[1], name: i[2] };
        continue;
      }
      const s = /^Source: (.+) \| Price: (\$[\d.,]+) each \((\w+)\) \| Lead time: (.+)$/.exec(l.trim());
      if (!s) continue;
      if (!item) {
        unparsed.push(`page ${p.pageNo}: ${l}`);
        continue;
      }
      rows.push({
        page: p.pageNo,
        sku: words(item.sku, p.pageNo),
        description: words(item.name, p.pageNo),
        category: none(),
        pack_size: none(),
        unit_price: price(s[2], s[3], p.pageNo),
        weight: none(),
        lead_time: lead(s[4], p.pageNo),
        in_stock: none(),
        source: s[1],
        extras: {},
      });
      n++;
    }
    if (!n) zero.push(p.pageNo);
  }
  return { rows, unparsed, zero, stated: NaN, date: /Compiled (\d{4}-\d{2}-\d{2})/.exec(pages[0].text)?.[1] ?? null };
}

/** LAYOUT 6: the quotation with headings two rows deep. The second heading row names the columns; a merged note at the foot is no row. */
function quoteSheet(pages: Page[]) {
  const rows: unknown[] = [];
  const text = pages[0].text;
  for (const l of text.split("\n")) {
    const c = l.split("\t").map((x) => x.trim());
    if (!/^[A-Z]{2}-\d+$/.test(c[0])) continue;
    const n = (x: string | undefined) => cellNumber(x);
    rows.push({
      page: 1,
      sku: words(c[0], 1),
      description: words(c[1], 1),
      category: none(),
      pack_size: n(c[2]) != null ? { value: n(c[2]), raw: c[2], page: 1 } : none(),
      weight: n(c[3]) != null ? { value: n(c[3]), unit: "kg", raw: c[3], page: 1 } : none(),
      unit_price: price(c[4], c[5] || null, 1),
      lead_time: n(c[6]) != null ? { value: n(c[6]), unit: "weeks", raw: c[6], page: 1 } : none(),
      in_stock: none(),
      source: null,
      extras: {},
    });
  }
  return {
    rows,
    unparsed: [] as string[],
    zero: [] as number[],
    stated: Number(/Quoted items: (\d+)/.exec(text)?.[1] ?? NaN),
    date: /valid from (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
  };
}

/** LAYOUT 7: the plain CSV. Quoted cells are split by the one row splitter; an empty price is not stated. */
function updateCsv(pages: Page[]) {
  const [, ...lines] = rowsOf(pages[0].text);
  const rows = lines.map((c) => ({
    page: 1,
    sku: words(c[0], 1),
    description: words(c[1], 1),
    category: none(),
    pack_size: none(),
    unit_price: price(c[2], c[3] || null, 1),
    weight: none(),
    lead_time: none(),
    in_stock: none(),
    source: null,
    extras: {},
  }));
  return {
    rows: rows as unknown[],
    unparsed: [] as string[],
    zero: [] as number[],
    stated: NaN,
    date: lines[0]?.[4] ?? null,
  };
}

const LAYOUTS: Array<{ is: (first: string) => boolean; parse: (pages: Page[]) => ReturnType<typeof priceList> }> = [
  { is: (t) => t.includes("Wholesale Price List"), parse: priceList },
  { is: (t) => t.includes("Stock and net price export"), parse: stockSheet },
  { is: (t) => t.includes("Price Survey"), parse: survey },
  { is: (t) => t.includes("quotation, valid from"), parse: quoteSheet },
  { is: (t) => t.startsWith("sku,description,price_usd_each"), parse: updateCsv },
];

export function standInModel(): Model {
  return {
    name: STANDIN_NAME,
    async sandbox({ schema, pages, extra }) {
      const t0 = Date.now();
      const layout = schema.name === "price_list" ? LAYOUTS.find((l) => l.is(pages[0]?.text ?? "")) : undefined;
      if (!layout) throw new Error(ONLY);
      const started = Math.floor(Date.now() / 1000);
      const got = layout.parse(pages);
      const kept = extra.find((f) => f.name === `cached_${PARSER_FILE}`)?.text;
      const report = {
        pages: pages.length,
        report_date: got.date,
        stated_rows: Number.isFinite(got.stated) ? got.stated : null,
        flagged_pages: got.zero,
        rounds: [
          {
            round: 1,
            started_at: started,
            ended_at: started,
            unparsed_lines: got.unparsed.length,
            pages_with_zero_rows: got.zero,
            extracted_rows: got.rows.length,
            failures: got.unparsed.length + got.zero.length,
          },
        ],
      };
      const files: SandboxFile[] = [
        { name: ROWS_FILE, text: got.rows.map((r) => JSON.stringify(r)).join("\n") },
        { name: REPORT_FILE, text: JSON.stringify(report) },
        {
          name: PARSER_FILE,
          text:
            kept ?? "# Stand-in parser. With a real model this file is the Python program it wrote for this layout.\n",
        },
      ];
      return { files, callMs: Date.now() - t0 };
    },
    /** The survey's addendum: a quote written as a sentence, read into the same row. */
    async page({ schema, pageNo, text }) {
      if (schema.name !== "price_list") throw new Error(ONLY);
      if (!text.includes("Addendum: late quote")) return JSON.stringify({ no_rows: true });
      const sku = /\b([A-Z]{2}-\d+)\b/.exec(text)?.[1];
      const from = /from (.+?) by phone/.exec(text)?.[1] ?? null;
      return JSON.stringify({
        page: pageNo,
        sku: words(sku, pageNo),
        description: {
          value: "Lock nut M8, nylon insert",
          raw: "the lock nut BW-1005 (M8, nylon insert)",
          page: pageNo,
        },
        category: none(),
        pack_size: { value: 200, raw: "packs of 200", page: pageNo },
        unit_price: { value: 0.09, unit: "usd_per_each", basis: "net", raw: "nine cents each, net", page: pageNo },
        weight: none(),
        lead_time: { value: 1, unit: "weeks", raw: "about a week", page: pageNo },
        in_stock: none(),
        source: from,
        extras: { received_by: { value: "phone", unit: null, basis: null, raw: "by phone", page: pageNo } },
      });
    },
  };
}
