/**
 * A HARDER SET FOR THE LAYOUT FINGERPRINT, MADE AFTER ITS RULE WAS FIXED (2026-11-21). Ten pairs: each pair is one layout
 * printed twice with other data, the way a real sender's next file differs from the last. Eight of the ten are built to
 * break the rule in a way a real file would: a month written in words in the title, a subtotal line that is there one month
 * and not the next, rows of data with no digit in them, a note that changes, section names that come from the data. Two are
 * plain, as a control. The pairs are only for measuring (eval/make/fingerprint.mts); they are not golden cases and have no
 * answer keys worth keeping. Every name and figure is invented.
 */
import type { Column, Item, Spec } from "./engine";

const money = (v: string | number | boolean) => `$${Number(v).toFixed(2)}`;
const COLS: Record<string, Column> = {
  sku: { head: "Part no.", field: "sku" },
  desc: { head: "Part", field: "description" },
  pack: { head: "Per box", field: "pack_size" },
  price: { head: "Trade price", field: "unit_price", as: money },
  stock: { head: "Stocked", field: "in_stock" },
};
const ITEMS: Array<[string, string, number, number, boolean]> = [
  ["KD-11", "Cup hook, brass", 20, 0.31, true],
  ["KD-12", "Screw eye, zinc", 50, 0.12, true],
  ["KD-13", "Picture wire, reel", 1, 4.4, false],
  ["KD-14", "Mirror plate", 10, 0.85, true],
  ["KD-15", "Hardboard pin, box", 1, 2.15, true],
  ["KD-16", "Panel pin, box", 1, 1.95, false],
  ["KD-17", "Corner brace", 8, 0.66, true],
  ["KD-18", "Shelf stud", 100, 0.04, true],
];
const items = (from: number, n: number): Item[] =>
  Array.from({ length: n }, (_, i) => {
    const [sku, d, pack, price, stock] = ITEMS[(from + i) % ITEMS.length];
    return {
      sku,
      description: d,
      pack_size: pack,
      unit_price: Math.round(price * (100 + from * 3)) / 100,
      in_stock: stock,
    };
  });
type Twin = { title: string[]; from: number; n: number; opts?: Spec["opts"]; items?: Item[] };
const pair = (
  id: string,
  why: string,
  format: Spec["format"],
  cols: string[],
  a: Twin,
  b: Twin,
): { id: string; why: string; a: Spec; b: Spec } => {
  const spec = (t: Twin, half: string): Spec => ({
    id: `${id}-${half}`,
    schema: "price_list",
    layout: id,
    format,
    title: t.title,
    columns: cols.map((c) => COLS[c]),
    items: t.items ?? items(t.from, t.n),
    opts: t.opts,
  });
  return { id, why, a: spec(a, "a"), b: spec(b, "b") };
};
const ALL = ["sku", "desc", "pack", "price", "stock"];
const words = (rows: Array<[string, string]>): Item[] =>
  rows.map(([sku, d]) => ({ sku, description: d, pack_size: null, unit_price: null, in_stock: null }));

export const FAIR = [
  pair(
    "fair-01-plain-sheet",
    "control: a plain sheet, other rows",
    "xlsx",
    ALL,
    { title: ["Kestrel Door Furniture", "Trade prices"], from: 0, n: 5 },
    { title: ["Kestrel Door Furniture", "Trade prices"], from: 3, n: 7 },
  ),
  pair(
    "fair-02-plain-pdf",
    "control: a plain PDF table over two pages, other rows",
    "pdf-table",
    ALL,
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 1,
      n: 8,
      opts: { perPage: 5, foot: "Kestrel trade prices." },
    },
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 4,
      n: 7,
      opts: { perPage: 5, foot: "Kestrel trade prices." },
    },
  ),
  pair(
    "fair-03-month-in-words",
    "the title names the month in words, so it changes every month",
    "xlsx",
    ALL,
    { title: ["Kestrel Door Furniture", "Trade prices for October"], from: 0, n: 5 },
    { title: ["Kestrel Door Furniture", "Trade prices for November"], from: 2, n: 5 },
  ),
  pair(
    "fair-04-subtotal-comes-and-goes",
    "a subtotal line with no digit in it is in one file and not the other",
    "csv",
    ALL,
    { title: [], from: 0, n: 4, opts: { noise: [{ after: 3, text: "Subtotal,,,," }] } },
    { title: [], from: 3, n: 5 },
  ),
  pair(
    "fair-05-rows-with-no-digit",
    "the rows of data carry no digit at all: a code in letters and a name",
    "csv",
    ["sku", "desc"],
    {
      title: [],
      from: 0,
      n: 0,
      items: words([
        ["KDA", "Cup hook, brass"],
        ["KDB", "Screw eye, zinc"],
        ["KDC", "Mirror plate"],
      ]),
    },
    {
      title: [],
      from: 0,
      n: 0,
      items: words([
        ["KDX", "Corner brace"],
        ["KDY", "Shelf stud"],
        ["KDZ", "Panel pin"],
        ["KDW", "Picture wire"],
      ]),
    },
  ),
  pair(
    "fair-06-note-that-changes",
    "a note under the table says something different each time",
    "xlsx",
    ALL,
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 0,
      n: 5,
      opts: { foot: "Prices held until the end of the month." },
    },
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 2,
      n: 6,
      opts: { foot: "Brass items are on allocation; ask before ordering." },
    },
  ),
  pair(
    "fair-07-sections-from-the-data",
    "section names come from the data, and differ between the two files",
    "xlsx",
    ALL,
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 0,
      n: 6,
      opts: {
        sections: [
          { before: 0, text: "BRASS" },
          { before: 3, text: "ZINC" },
        ],
      },
    },
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 2,
      n: 6,
      opts: {
        sections: [
          { before: 0, text: "STEEL" },
          { before: 2, text: "PLASTIC" },
          { before: 4, text: "SUNDRIES" },
        ],
      },
    },
  ),
  pair(
    "fair-08-footer-with-a-name",
    "a PDF footer names who printed it, in words",
    "pdf-table",
    ALL,
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 0,
      n: 6,
      opts: { perPage: 4, foot: "Printed for the northern counter." },
    },
    {
      title: ["Kestrel Door Furniture", "Trade prices"],
      from: 3,
      n: 6,
      opts: { perPage: 4, foot: "Printed for the southern counter." },
    },
  ),
  pair(
    "fair-09-cards-with-gaps",
    "PDF cards where the second file leaves a field blank on every card, so one label never prints",
    "pdf-blocks",
    ALL,
    { title: ["Kestrel Door Furniture", "Item cards"], from: 0, n: 4 },
    {
      title: ["Kestrel Door Furniture", "Item cards"],
      from: 2,
      n: 0,
      items: items(2, 4).map((it) => ({ ...it, in_stock: null })),
    },
  ),
  pair(
    "fair-10-fixed-width-text",
    "a text table, other rows of other widths",
    "txt",
    ALL,
    { title: ["Kestrel Door Furniture", "Trade prices"], from: 0, n: 4 },
    { title: ["Kestrel Door Furniture", "Trade prices"], from: 4, n: 6 },
  ),
];
