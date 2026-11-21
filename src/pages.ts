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

export type Page = {
  pageNo: number;
  text: string;
  /** The sheet's name, when the page is a sheet of a workbook. */ label?: string;
};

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
    const mark =
      t.startsWith(`-- ${k} of `) && t.endsWith(" --") ? Number(t.slice(`-- ${k} of `.length, -" --".length)) : NaN;
    if (Number.isInteger(mark) && mark >= k && (total == null || mark === total)) {
      total = mark;
      out.push({ pageNo: k, text: at.join("\n").trim() });
      at = [];
      continue;
    }
    at.push(line);
  }
  const rest = at.join("\n").trim();
  const pages = !out.length
    ? [{ pageNo: 1, text: text.trim() }]
    : rest
      ? [...out, { pageNo: out.length + 1, text: rest }]
      : out;
  // A page that is a sheet of a workbook (text.ts writes "# Sheet: name" as its first line) carries the sheet's name.
  return pages.map((p) => {
    const m = /^# Sheet: (.*)$/m.exec(p.text.split("\n", 1)[0]);
    return m ? { ...p, label: m[1].trim() } : p;
  });
}

/** The pages as one text again, each ended with its page line (what the model's sandbox is given). Pure. */
export const textOfPages = (pages: Page[]): string =>
  pages.map((p) => `${p.text}\n\n-- ${p.pageNo} of ${pages.length} --\n`).join("\n");

/** A line's shape: each run of words one "a", each run of digits one "9", spaces one, other marks kept. Format only. Pure. */
export function shapeOf(line: string): string {
  let out = "";
  let last = "";
  for (const ch of line.trim()) {
    const lower = ch.toLowerCase(),
      upper = ch.toUpperCase();
    const c = ch >= "0" && ch <= "9" ? "9" : lower !== upper ? "a" : ch === " " || ch === "\t" ? " " : ch;
    if (c !== last || (c !== "a" && c !== "9" && c !== " ")) out += c;
    last = c;
  }
  // Several words in a row are one mark, so a three-word description and a one-word one give the same row shape.
  return out.replace(/a( a)+/g, "a");
}

/**
 * THE LAYOUT FINGERPRINT: a hash of the template's own words, which are told from the data by one plain rule.
 *
 *   - A line (in a sheet, a row of cells) with NO DIGIT in it is taken as the template's: a title, a row of headings, a section
 *     name, a note. A row of data almost always carries a number, a code or a date.
 *   - In a line that does carry digits, a short label before a colon is the template's ("Invoice number: 4107" gives
 *     "invoice number").
 *
 * Those words, lower-cased, as one sorted set, are hashed with the usual number of cells in a line. Two files of one template
 * with other data share it. The words are hashed, never read for what they mean.
 *
 * Long documents are sampled: the first three pages, the middle and the last.
 *
 * WHERE IT IS WEAK, said plainly: rows of data with no digit in them (a list of names) are taken for template lines, so two
 * such files of one template will not match; and a template that prints the date in words in its title changes each month.
 * A miss costs a full first read. A wrong match is safe: a kept parser is run through the same checks as a new one and fixed
 * when it fails, so it costs a round, never a wrong row. Measured counts are in eval/scorecards/fingerprint.md. Pure.
 */
export function fingerprintOf(pages: Page[]): string {
  const n = pages.length;
  const pick = Array.from(new Set([0, 1, 2, Math.floor(n / 2), n - 1].filter((i) => i >= 0 && i < n)));
  const words = new Set<string>();
  const cells = new Map<number, number>();
  const tidy = (x: string) => x.trim().replace(/\s+/g, " ").toLowerCase();
  const hasDigit = (x: string) => /[0-9]/.test(x);
  for (const i of pick)
    for (const line of pages[i].text.split("\n")) {
      if (!line.trim()) continue;
      const count = line.split("\t").length;
      cells.set(count, (cells.get(count) ?? 0) + 1);
      if (!hasDigit(line)) {
        words.add(tidy(line.replace(/\t+/g, " | ")));
        continue;
      }
      for (const part of line.split(/\t|\s\|\s/)) {
        const at = part.indexOf(":");
        const label = at > 0 ? tidy(part.slice(0, at)) : "";
        if (label && !hasDigit(label) && label.split(" ").length <= 4) words.add(`${label}:`);
      }
    }
  const usual = Array.from(cells).sort((x, y) => y[1] - x[1] || y[0] - x[0])[0]?.[0] ?? 0;
  return createHash("sha256")
    .update(JSON.stringify({ words: Array.from(words).sort(), usual }))
    .digest("hex");
}

/**
 * THE HEADING ROW, AS A SECOND, LOOSER KEY FOR A LAYOUT. When the fingerprint above misses (a month in the title, a subtotal
 * line that comes and goes, a note that changes), a table still has the same row of headings. That row is taken to be the
 * line with no digit in it that splits into the most cells, by tabs or by one of the separators a file is written with, and
 * it counts only when it has at least three cells. Its cells, lower-cased, are hashed.
 *
 * Null when no such line is there: a PDF's table (its cells are one run of words), a table with no headings, a table of two
 * columns. Those have only the fingerprint. As with the fingerprint, a wrong match costs a round and never a wrong row. Pure.
 */
export function headingKeyOf(pages: Page[]): string | null {
  let best: string[] = [];
  for (const line of (pages[0]?.text ?? "").split("\n").slice(0, 80)) {
    if (!line.trim() || /[0-9]/.test(line) || line.startsWith("# Sheet: ")) continue;
    const cells = ["\t", ",", ";", "|"]
      .map((sep) =>
        line
          .split(sep)
          .map((c) => c.trim().replace(/\s+/g, " ").toLowerCase())
          .filter(Boolean),
      )
      .sort((a, b) => b.length - a.length)[0];
    if (cells.length > best.length) best = cells;
  }
  return best.length >= 3 ? createHash("sha256").update(JSON.stringify(best)).digest("hex") : null;
}
