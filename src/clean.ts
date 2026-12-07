/**
 * THE DATA CLEANER: a messy table made into clean typed columns, with every change written down.
 *
 * It changes only the form of a cell, never what it means: spaces, thousands separators, a currency sign or a percent sign
 * moved into the column's unit, a date written another way, a mark with no letter or digit taken as empty, a title above
 * the headings and empty rows left out. A cell that does not fit its column's type is left as it was, and said. A date
 * whose order of day and month the column does not settle is left as it was, and said. Words are never interpreted: "Yes",
 * "n/a" or "TBD" stay as they are. Every change is one line of the report: the row, the column, before, after, and why.
 *
 * Pure: a table in, a cleaned table and its report out. `reader clean` reads the file and writes both.
 */
import { cellNumber } from "./rowCells";

export type ColumnType = "number" | "date" | "text" | "empty";
export type CleanColumn = {
  name: string;
  /** The heading as printed, before any change. */ heading: string;
  type: ColumnType;
  /** For a number column, the sign every figure carried ("$", "%"), or none. */ unit: string | null;
  /** For a column left as text, the rows that kept it from being a number or a date column. */ blockers: number[];
};
export type Change = { row: number; column: string; before: string; after: string; why: string };
export type Cleaned = {
  /** The source row the headings were on (counted from 1). */ headingRow: number;
  columns: CleanColumn[];
  rows: Array<{ source: number; values: Array<string | number | null> }>;
  changes: Change[];
  /** What the cleaner noticed and did not change. */ notes: string[];
};

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? `${y}-${pad(m)}-${pad(d)}`
    : null;
};
/** A month's English name, or its first three letters. */
const monthOf = (w: string): number => {
  const x = w.toLowerCase().replace(/\.$/, "");
  const i = MONTHS.findIndex((m) => m === x || (x.length === 3 && m.startsWith(x)));
  return i + 1;
};

/** A date in a shape that settles itself, or a slash date's two numbers left for the column to settle. Pure. */
function dateShape(t: string): { iso: string } | { a: number; b: number; y: number } | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    const d = iso(+m[1], +m[2], +m[3]);
    return d ? { iso: d } : null;
  }
  m = /^(\d{1,2}) ([A-Za-z]{3,9}\.?),? (\d{4})$/.exec(t);
  if (m && monthOf(m[2])) {
    const d = iso(+m[3], monthOf(m[2]), +m[1]);
    return d ? { iso: d } : null;
  }
  m = /^([A-Za-z]{3,9}\.?) (\d{1,2}),? (\d{4})$/.exec(t);
  if (m && monthOf(m[1])) {
    const d = iso(+m[3], monthOf(m[1]), +m[2]);
    return d ? { iso: d } : null;
  }
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (m) return { a: +m[1], b: +m[2], y: +m[3] };
  return null;
}

/** A cell's form tidied: ends trimmed, runs of spaces made one, a mark with no letter or digit made empty. Pure. */
function tidy(raw: string): { text: string; why: string | null } {
  const spaced = raw.replace(/\s+/g, " ").trim();
  if (spaced && !/[\p{L}\p{N}]/u.test(spaced))
    return { text: "", why: "a mark with no letter or digit, taken as empty" };
  return { text: spaced, why: spaced !== raw ? "spaces trimmed" : null };
}

/**
 * The headings: among the first twenty rows, the one with the most filled cells and no figure or date among them (the first
 * such row on a tie). A title above a table fills fewer cells than its headings. `--heading-row` overrides it. Pure.
 */
function headingRowOf(rows: string[][]): number {
  let best = 0,
    most = 1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const filled = rows[i].map((c) => tidy(c ?? "").text).filter(Boolean);
    if (filled.length > most && filled.every((c) => cellNumber(c) == null && dateShape(c) == null)) {
      most = filled.length;
      best = i;
    }
  }
  return best;
}

export function cleanTable(rows: string[][], opts: { headingRow?: number } = {}): Cleaned {
  const changes: Change[] = [];
  const notes: string[] = [];
  const h = opts.headingRow != null ? opts.headingRow - 1 : headingRowOf(rows);
  for (let i = 0; i < h; i++)
    if (rows[i].some((c) => tidy(c ?? "").text))
      notes.push(
        `row ${i + 1} is above the headings (a title or a note) and is left out: "${rows[i].filter(Boolean).join(" | ")}"`,
      );
  // A loop, not Math.max(...rows): spreading a sheet of 100k+ rows as arguments overflows the call stack.
  let width = 0;
  for (let i = h; i < rows.length; i++) width = Math.max(width, rows[i].length);
  const seen = new Map<string, number>();
  const heads = Array.from({ length: width }, (_, j) => {
    const printed = rows[h]?.[j] ?? "";
    let name = tidy(printed).text || `column ${j + 1}`;
    const n = (seen.get(name.toLowerCase()) ?? 0) + 1;
    seen.set(name.toLowerCase(), n);
    if (n > 1) name = `${name} (${n})`;
    if (name !== printed)
      changes.push({
        row: h + 1,
        column: name,
        before: printed,
        after: name,
        why: printed.trim()
          ? n > 1
            ? "a heading used twice, numbered"
            : "spaces trimmed"
          : "a column with no heading, named by its place",
      });
    return { name, printed };
  });

  // The body: tidied, with empty rows and repeats of the heading row left out.
  const headText = heads.map((x) => tidy(x.printed).text.toLowerCase()).join("\u001f");
  const body: Array<{ source: number; cells: string[] }> = [];
  for (let i = h + 1; i < rows.length; i++) {
    const cells = Array.from({ length: width }, (_, j) => {
      const raw = rows[i][j] ?? "";
      const t = tidy(raw);
      if (t.why) changes.push({ row: i + 1, column: heads[j].name, before: raw, after: t.text, why: t.why });
      return t.text;
    });
    if (cells.every((c) => !c)) {
      if (rows[i].some((c) => c)) continue; // a row of marks only: its cells' changes are already said
      notes.push(`row ${i + 1} is empty and is left out`);
      continue;
    }
    if (cells.map((c) => c.toLowerCase()).join("\u001f") === headText) {
      notes.push(`row ${i + 1} repeats the headings and is left out`);
      continue;
    }
    if (width > 2 && cells.filter(Boolean).length === 1)
      notes.push(
        `row ${i + 1} has one cell filled ("${cells.find(Boolean)}"): perhaps a section name or a note; kept as a row`,
      );
    body.push({ source: i + 1, cells });
  }

  const columns: CleanColumn[] = heads.map((head, j) => {
    const filled = body.filter((r) => r.cells[j]);
    if (!filled.length) return { name: head.name, heading: head.printed, type: "empty", unit: null, blockers: [] };
    const nums = filled.map((r) => cellNumber(r.cells[j]));
    if (nums.every((x) => x != null)) {
      const signs = new Set(
        filled.map((r) => (r.cells[j].includes("$") ? "$" : r.cells[j].trim().endsWith("%") ? "%" : "")),
      );
      const unit = signs.size === 1 && !signs.has("") ? [...signs][0] : null;
      if (signs.size > 1)
        notes.push(`column "${head.name}": some figures carry a sign and some do not; no unit is given to the column`);
      return { name: head.name, heading: head.printed, type: "number", unit, blockers: [] };
    }
    const dates = filled.map((r) => dateShape(r.cells[j]));
    if (dates.every((x) => x != null)) {
      const slash = dates.filter((x): x is { a: number; b: number; y: number } => !("iso" in x));
      const dayFirst = slash.some((x) => x.a > 12),
        monthFirst = slash.some((x) => x.b > 12);
      if (!slash.length || dayFirst !== monthFirst)
        return { name: head.name, heading: head.printed, type: "date", unit: null, blockers: [] };
      notes.push(
        `column "${head.name}": dates written with slashes ${dayFirst ? "put the day first in some rows and the month first in others" : "never show whether the day or the month comes first"}; left as written`,
      );
    }
    const blockers = filled.filter((_, k) => nums[k] == null && dates[k] == null).map((r) => r.source);
    const mostlyFigures = nums.filter((x) => x != null).length >= filled.length / 2;
    if (mostlyFigures)
      notes.push(`column "${head.name}" is mostly figures, kept as text because of rows ${blockers.join(", ")}`);
    return {
      name: head.name,
      heading: head.printed,
      type: "text",
      unit: null,
      blockers: mostlyFigures ? blockers : [],
    };
  });

  // Settled once per column: whether its slash dates put the day first.
  const dayFirstOf = heads.map((_, j) =>
    body.some((x) => {
      const d = dateShape(x.cells[j] ?? "");
      return d != null && !("iso" in d) && d.a > 12;
    }),
  );
  const out = body.map((r) => ({
    source: r.source,
    values: r.cells.map((c, j): string | number | null => {
      const col = columns[j];
      if (!c) return null;
      if (col.type === "number") {
        const v = cellNumber(c)!;
        if (String(v) !== c)
          changes.push({
            row: r.source,
            column: col.name,
            before: c,
            after: String(v),
            why: col.unit ? `a figure; the sign "${col.unit}" moved to the column's unit` : "a figure, written plainly",
          });
        return v;
      }
      if (col.type === "date") {
        const d = dateShape(c)!;
        const slash = !("iso" in d);
        const dayFirst = dayFirstOf[j];
        const v = "iso" in d ? d.iso : slash ? iso(d.y, dayFirst ? d.b : d.a, dayFirst ? d.a : d.b) : null;
        if (v == null) return c;
        if (v !== c)
          changes.push({
            row: r.source,
            column: col.name,
            before: c,
            after: v,
            why:
              "a date, written YYYY-MM-DD" +
              (slash ? (dayFirst ? " (the column puts the day first)" : " (the column puts the month first)") : ""),
          });
        return v;
      }
      return c;
    }),
  }));
  return { headingRow: h + 1, columns, rows: out, changes, notes };
}

/** A value for a CSV cell: quoted when it holds a separator, a quote or a line break, and a leading = + - @ made text. Pure. */
export function csvCell(v: string | number | null): string {
  if (v == null) return "";
  const t = typeof v === "number" ? String(v) : /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
