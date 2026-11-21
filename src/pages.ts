/**
 * THE TEXT OF EACH PAGE, AND THE LAYOUT FINGERPRINT.
 *
 * The text is the file's own extraction (text.ts: pdf.js through pdf-parse, which ends each page with its own line
 * "-- N of M --"). The pages are cut from that text at those lines, in order.
 *
 * The layout fingerprint (the parser cache's key) is made from the pages' line SHAPES only: every run of letters one mark,
 * every run of digits another, so two documents of one template and different data share it. No word is read for what it
 * means.
 */
import { createHash } from "node:crypto";

export type Page = { pageNo: number; text: string };

/**
 * A document's pages from its text: cut at pdf-parse's own page lines "-- k of M --", k = 1..M in order (our own extracted
 * text layout, never the document's words). Text with no such lines (a sheet, plain text) is one page. Pure.
 */
export function pagesOf(text: string): Page[] {
  const lines = text.split("\n");
  const out: Page[] = [];
  let at: string[] = [];
  let total: number | null = null;
  for (const line of lines) {
    const k = out.length + 1;
    const t = line.trim();
    const mark = t.startsWith(`-- ${k} of `) && t.endsWith(" --") ? Number(t.slice(`-- ${k} of `.length, -" --".length)) : NaN;
    if (Number.isInteger(mark) && mark >= k && (total == null || mark === total)) {
      total = mark;
      out.push({ pageNo: k, text: at.join("\n").trim() });
      at = [];
      continue;
    }
    at.push(line);
  }
  const rest = at.join("\n").trim();
  if (!out.length) return [{ pageNo: 1, text: text.trim() }];
  if (rest) out.push({ pageNo: out.length + 1, text: rest });
  return out;
}

/** The pages as one text again, each ended with its page line (what the model's sandbox is given). Pure. */
export const textOfPages = (pages: Page[]): string => pages.map((p) => `${p.text}\n\n-- ${p.pageNo} of ${pages.length} --\n`).join("\n");

/** A line's shape: each run of words one "a", each run of digits one "9", spaces one, other marks kept. Format only. Pure. */
export function shapeOf(line: string): string {
  let out = "";
  let last = "";
  for (const ch of line.trim()) {
    const lower = ch.toLowerCase(), upper = ch.toUpperCase();
    const c = ch >= "0" && ch <= "9" ? "9" : lower !== upper ? "a" : ch === " " || ch === "\t" ? " " : ch;
    if (c !== last || (c !== "a" && c !== "9" && c !== " ")) out += c;
    last = c;
  }
  // Several words in a row are one mark, so a three-word description and a one-word one give the same row shape.
  return out.replace(/a( a)+/g, "a");
}

/** How many of a one-page document's first lines make its fingerprint. */
const TOP_LINES = 6;

/**
 * THE LAYOUT FINGERPRINT.
 * Two pages or more: the lines that are printed again on at least two of the sampled pages (the first three, the middle and
 * the last), digits aside, are the template's own lines (a title, the column headings, a footer); their shapes, as one sorted
 * set, are hashed. The rows of data are not part of it, so two reports printed from one template share it.
 * One page (a sheet, a one-page PDF): there is no second page to compare, so the shapes of its first lines and its usual
 * number of cells in a line are hashed.
 * It is loose on purpose: a parser kept for a layout is run through the same checks as a new one and fixed when they fail, so
 * a wrong match costs a round, never a wrong row. Pure.
 */
export function fingerprintOf(pages: Page[]): string {
  const n = pages.length;
  const topOf = (onePage: boolean): string => {
    const lines = pages[0].text.split("\n").filter((l) => l.trim());
    const cells = new Map<number, number>();
    for (const l of lines) { const c = l.split("\t").length; cells.set(c, (cells.get(c) ?? 0) + 1); }
    const usual = Array.from(cells).sort((x, y) => y[1] - x[1] || y[0] - x[0])[0]?.[0] ?? 0;
    return createHash("sha256").update(JSON.stringify({ top: lines.slice(0, TOP_LINES).map(shapeOf), usual, onePage })).digest("hex");
  };
  if (n === 1) return topOf(true);
  const pick = Array.from(new Set([0, 1, 2, Math.floor(n / 2), n - 1].filter((i) => i >= 0 && i < n)));
  const seen = new Map<string, number>();
  const digitsAside = (l: string) => l.trim().replace(/[0-9]+/g, "9");
  for (const i of pick) for (const l of Array.from(new Set(pages[i].text.split("\n").map(digitsAside).filter((x) => x.length > 1)))) seen.set(l, (seen.get(l) ?? 0) + 1);
  const shapes = Array.from(new Set(Array.from(seen).filter(([, c]) => c >= 2).map(([l]) => shapeOf(l)))).sort();
  // No line is printed twice: nothing marks the template, so the first page's top lines stand in, as for one page.
  if (!shapes.length) return topOf(false);
  return createHash("sha256").update(JSON.stringify({ shapes, onePage: false })).digest("hex");
}
