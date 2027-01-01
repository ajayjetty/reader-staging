/**
 * READING BY A COLUMN MAP: NO MODEL AT ALL. For a sheet, a CSV or a text table whose columns the user can name, the user says
 * which heading is which field, in what unit, and which words mean yes and no. Code does the rest, the same way every time.
 * Nothing is sent anywhere and nothing costs anything.
 *
 * The rule that keeps this honest: THE MAP IS THE USER'S WORD, AND CODE GUESSES NOTHING. A heading is matched exactly as the
 * map spells it (case and spaces aside). A cell that is not of its field's type is stored as none with its words kept. A row
 * that is skipped is named in a flag. There are no synonyms, no "probably the price column".
 *
 * It is a model in the pipeline's sense (extract.ts Model): it hands back rows and a report, and everything after it (the
 * check against the schema, the save, the trust order, the conflicts, the exports) is the same code as for a real model.
 *
 * What it cannot read: a PDF table (its cells arrive as one run of words with no way to tell where one ends), and anything
 * whose layout is not a table.
 */
import { z } from "zod";
import type { Model, SandboxFile } from "./extract";
import { addressOf, PARSER_FILE, REPORT_FILE, ROWS_FILE } from "./handback";
import type { Page } from "./pages";
import { cellNumber, csvLines, splitRow } from "./rowCells";
import type { Field, Schema } from "./schema";

export const DATE_FORMATS = ["YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY", "D MMMM YYYY", "MMM D, YYYY"] as const;
const COLUMN = z
  .object({
    /** The heading over the column, as the file spells it. */ heading: z.string().min(1).optional(),
    /** Or the column's place, counted from 1, for a file with no headings. */ column: z
      .number()
      .int()
      .positive()
      .optional(),
    /** A number's unit, when every cell of the column is in one unit. */ unit: z.string().min(1).optional(),
    /** Or the unit words that follow the number in the cell, each with the unit it means ("3 weeks": {"weeks": "weeks", "week": "weeks"}). */ unitWords:
      z.record(z.string(), z.string()).optional(),
    basis: z.string().min(1).optional(),
    /** The words that mean yes and no, for a yes-or-no field. */ yes: z.array(z.string()).optional(),
    no: z.array(z.string()).optional(),
    /** How a day is written. */ dateFormat: z.enum(DATE_FORMATS).optional(),
    /** The file's words for a list field, each with the schema's value it means. */ values: z
      .record(z.string(), z.string())
      .optional(),
  })
  .strict()
  .refine((c) => (c.heading != null) !== (c.column != null), {
    message: "a column is named by its heading or by its place, one of the two",
  });
const SHARED = z
  .object({
    /** The label before the colon, on a line above the table ("Invoice number"). */ label: z.string().min(1),
    unit: z.string().optional(),
    dateFormat: z.enum(DATE_FORMATS).optional(),
  })
  .strict();
const MAP = z
  .object({
    schema: z.string().min(1),
    /** The sheet to read, by name; the first sheet when not given. */ sheet: z.string().optional(),
    /** What separates cells: a character; "spaces" for two spaces or more; "fixed" for a text table whose columns start where their headings start. A workbook's cells need none. A CSV is "," unless said. */ separator:
      z.string().optional(),
    /** Each field with its column: a heading as text, or the full form. */ columns: z.record(
      z.string(),
      z.union([z.string().min(1), COLUMN]),
    ),
    /** Facts printed once above the table and true of every row. */ shared: z
      .record(z.string(), z.union([z.string().min(1), SHARED]))
      .optional(),
    /** The file has no row of headings; columns are named by place, and the table starts at this line of the sheet (1 unless said). */ firstRow:
      z.number().int().positive().optional(),
    /** Section lines (a line with one cell filled, above a group of rows) give this field to the rows under them, by the words the map lists. */
    sections: z
      .object({ field: z.string().min(1), values: z.record(z.string(), z.string()) })
      .strict()
      .optional(),
    /**
     * What the file itself states about its table, to check the read against: the label of the line that gives the count of rows
     * ("Total items"), and for a number field the label of the line that gives its total ("Total due"). The line is never a row.
     */
    stated: z
      .object({ rows: z.string().min(1).optional(), sums: z.record(z.string(), z.string().min(1)).optional() })
      .strict()
      .optional(),
    /** A pattern (a regular expression, written by the user) that a row's key cell must fit; a line whose key cell does not fit is passed over and named. For a sheet with notes or totals under its table. */
    keyPattern: z.string().min(1).optional(),
    /** A field the file does not print, counted from 1 down the rows (a line number). */ counted: z
      .string()
      .optional(),
    /** The day the file is as of, when the user knows it (YYYY-MM-DD). Never read from the file by this reader. */ reportDate:
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
  })
  .strict();
export type ColumnMap = z.infer<typeof MAP>;
type Col = z.infer<typeof COLUMN>;

export function parseMap(input: unknown, schema: Schema): ColumnMap {
  const got = MAP.safeParse(input);
  if (!got.success)
    throw new Error(
      `This column map cannot be used: ${got.error.issues.map((i) => `${i.path.join(".") || "map"}: ${i.message}`).join("; ")}.`,
    );
  const map = got.data;
  if (map.schema !== schema.name)
    throw new Error(`This column map is for the schema "${map.schema}", not "${schema.name}".`);
  const names = new Set(schema.fields.map((f) => f.name));
  for (const f of [
    ...Object.keys(map.columns),
    ...Object.keys(map.shared ?? {}),
    ...(map.counted ? [map.counted] : []),
    ...(map.sections ? [map.sections.field] : []),
    ...Object.keys(map.stated?.sums ?? {}),
  ])
    if (!names.has(f)) throw new Error(`The column map names "${f}", which is no field of ${schema.name}.`);
  const byPlace = Object.values(map.columns).filter((c) => typeof c !== "string" && c.column != null).length;
  if (byPlace && byPlace !== Object.keys(map.columns).length)
    throw new Error("A column map names its columns by heading or by place, not some of each.");
  return map;
}

const norm = (x: string) => x.trim().replace(/\s+/g, " ").toLowerCase();
/** Whether a cell is the line's label: the label alone, or the label and then a colon, an equals sign or a figure. "Total" is not "Total items". Pure. */
const labelled = (cell: string, label: string): boolean => {
  const c = norm(cell),
    l = norm(label);
  return c === l || (c.startsWith(l) && /^(\s*[:=]|\s+[-$\d])/.test(c.slice(l.length)));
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
const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** A day as written, by the format the map names. Null when the cell is not of that format (never tried another way). Pure. */
export function dayOf(cell: string, format: (typeof DATE_FORMATS)[number] = "YYYY-MM-DD"): string | null {
  const t = cell.trim();
  let m: RegExpExecArray | null;
  if (format === "YYYY-MM-DD") return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
  if (format === "MM/DD/YYYY" || format === "DD/MM/YYYY") {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (!m) return null;
    return format === "MM/DD/YYYY" ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]);
  }
  if (format === "D MMMM YYYY") {
    m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(t);
    const i = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
    return m && i >= 0 ? iso(+m[3], i + 1, +m[1]) : null;
  }
  m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(t);
  const i = m ? MONTHS.findIndex((x) => x.startsWith(m![1].toLowerCase())) : -1;
  return m && i >= 0 ? iso(+m[3], i + 1, +m[2]) : null;
}

/** One cell as the value the hand-back carries: typed by the field and the map, or no value with its words kept. Pure. */
export function cellValue(
  f: Field,
  c: Col | { unit?: string; dateFormat?: (typeof DATE_FORMATS)[number] },
  cell: string,
  page: number,
): unknown {
  const raw = cell.trim();
  if (!raw) return undefined;
  const col = c as Col;
  const kept = { value: null, unit: null, basis: col.basis ?? null, raw, page };
  const of = (value: unknown, unit: string | null = null) => ({ value, unit, basis: col.basis ?? null, raw, page });
  switch (f.type) {
    case "text":
      return of(raw);
    case "email":
      return of(raw);
    case "date": {
      const d = dayOf(raw, col.dateFormat);
      return d ? of(d) : kept;
    }
    case "boolean": {
      if ((col.yes ?? []).map(norm).includes(norm(raw))) return of(true);
      if ((col.no ?? []).map(norm).includes(norm(raw))) return of(false);
      return kept;
    }
    case "enum": {
      const hit =
        Object.entries(col.values ?? {}).find(([k]) => norm(k) === norm(raw))?.[1] ??
        f.values!.find((v) => norm(v) === norm(raw));
      return hit ? of(hit) : kept;
    }
    case "number":
    case "integer": {
      const whole = cellNumber(raw);
      // The field's own unit when it has one and the map names none: the user mapped this column to this field.
      if (whole != null && !col.unitWords)
        return of(whole, col.unit ?? f.unit ?? (f.units?.length === 1 ? f.units[0] : null));
      const m = /^(-?[$\d][\d,.]*)\s*(\S.*)$/.exec(raw);
      const n = m ? cellNumber(m[1]) : null;
      const word = m ? Object.entries(col.unitWords ?? {}).find(([k]) => norm(k) === norm(m[2]))?.[1] : undefined;
      return n != null && word ? of(n, word) : kept;
    }
  }
}

/** The lines of the page as rows of cells: a workbook's sheet by its tabs, anything else by the separator. Pure. */
function tableOf(
  text: string,
  map: ColumnMap,
  fileName: string,
): { lines: Array<{ line: number; cells: string[]; raw: string }>; why?: string } {
  let body = text;
  if (/^# Sheet: /m.test(text)) {
    const sheets = text
      .split(/^# Sheet: /m)
      .filter(Boolean)
      .map((s) => ({ name: s.split("\n")[0].trim(), body: s.slice(s.indexOf("\n") + 1) }));
    const sheet = map.sheet ? sheets.find((s) => s.name === map.sheet) : sheets[0];
    if (!sheet)
      return {
        lines: [],
        why: `the workbook has no sheet named "${map.sheet}" (it has ${sheets.map((s) => s.name).join(", ")})`,
      };
    body = sheet.body;
    return {
      lines: body.split("\n").map((l, i) => ({ line: i + 1, raw: l, cells: l.split("\t").map((c) => c.trim()) })),
    };
  }
  const sep = map.separator ?? (/\.tsv$/i.test(fileName) ? "\t" : ",");
  if (sep === "spaces" || sep === "fixed")
    return {
      lines: body.split("\n").map((l, i) => ({
        line: i + 1,
        raw: l,
        cells: l
          .trim()
          .split(/\s{2,}/)
          .map((c) => c.trim()),
      })),
    };
  // A CSV's rows: a line break inside a quoted cell stays inside its cell.
  return { lines: csvLines(body, sep).map((l) => ({ line: l.line, raw: l.text, cells: splitRow(l.text, sep) })) };
}

/** A file read by its map: the lines the hand-back carries, the flags for every line passed over, and why it could not be read at all. Pure. */
export function readByMap(
  schema: Schema,
  map: ColumnMap,
  pages: Page[],
  fileName: string,
): {
  rows: unknown[];
  notes: string[];
  why?: string;
  /** The count of rows the file itself states, when the map says where. */ statedRows?: number | null;
} {
  // A workbook's sheets are its pages; the sheet the map names (the first, when it names none) is the page that is read.
  const sheets = pages.filter((p) => p.label != null);
  if (pages.length > 1 && sheets.length !== pages.length)
    return {
      rows: [],
      notes: [],
      why: "a column map reads a sheet, a CSV or a text table; this file has pages (a PDF's table cells cannot be told apart by code)",
    };
  const sheet = map.sheet ? sheets.find((p) => p.label === map.sheet) : pages[0];
  if (!sheet)
    return {
      rows: [],
      notes: [],
      why: `the workbook has no sheet named "${map.sheet}" (it has ${sheets.map((p) => p.label).join(", ")})`,
    };
  const pageNo = sheet.pageNo;
  const { lines, why } = tableOf(sheet.text, map, fileName);
  if (why) return { rows: [], notes: [], why };
  const cols = Object.entries(map.columns).map(([field, c]) => ({
    field,
    f: schema.fields.find((x) => x.name === field)!,
    col: (typeof c === "string" ? { heading: c } : c) as Col,
  }));
  // What a word means is the map-writer's to say. Code holds no list of its own of the words for yes and no.
  const unsaid = cols.filter((c) => c.f.type === "boolean" && !(c.col.yes?.length && c.col.no?.length));
  if (unsaid.length)
    return {
      rows: [],
      notes: [],
      why: `the map does not say which words mean yes and no for ${unsaid.map((c) => c.field).join(", ")}. Add them, for example "yes": ["Y"], "no": ["N"]`,
    };
  let start = (map.firstRow ?? 1) - 1,
    at: number[];
  if (cols[0].col.column != null) at = cols.map((c) => c.col.column! - 1);
  else {
    // The row of headings: the first line that holds every heading the map names, each spelled as the map spells it.
    const want = cols.map((c) => norm(c.col.heading!));
    const head = lines.findIndex((l) => want.every((w) => l.cells.some((x) => norm(x) === w)));
    if (head < 0) {
      const best = lines
        .map((l) => want.filter((w) => l.cells.some((x) => norm(x) === w)).length)
        .reduce((a, b) => Math.max(a, b), 0);
      const missing = want.filter((w) => !lines.some((l) => l.cells.some((x) => norm(x) === w)));
      return {
        rows: [],
        notes: [],
        why: `no line of the file holds all the headings the map names${missing.length ? ` (not found anywhere: ${missing.map((m) => `"${m}"`).join(", ")})` : ` (the most on one line is ${best} of ${want.length})`}`,
      };
    }
    at = want.map((w) => lines[head].cells.findIndex((x) => norm(x) === w));
    start = head + 1;
    // A fixed-width table: each column starts where its heading starts, so an empty cell does not shift the ones after it.
    if (map.separator === "fixed") {
      const starts: number[] = [];
      const h = lines[head].raw;
      for (let i = 0; i < h.length; i++)
        if (h[i] !== " " && (i === 0 || (h[i - 1] === " " && (i === 1 || h[i - 2] === " ")))) starts.push(i);
      for (const l of lines.slice(start))
        l.cells = starts.map((from, k) => l.raw.slice(from, starts[k + 1] ?? undefined).trim());
    }
  }
  // What is printed once above the table: "Label: value" on a line of its own, or in a cell.
  const above = lines.slice(0, cols[0].col.column != null ? lines.length : start).flatMap((l) => l.cells);
  const shared: Record<string, unknown> = {};
  const notes: string[] = [];
  for (const [field, s] of Object.entries(map.shared ?? {})) {
    const sh = typeof s === "string" ? { label: s } : s;
    const hit = above.find((x) => norm(x).startsWith(`${norm(sh.label)}:`));
    if (!hit) {
      notes.push(`the map's "${sh.label}:" was not found above the table; ${field} is not stated`);
      continue;
    }
    shared[field] = cellValue(
      schema.fields.find((x) => x.name === field)!,
      sh,
      hit.slice(hit.indexOf(":") + 1),
      pageNo,
    );
  }
  let keyFits: RegExp | null = null;
  if (map.keyPattern) {
    try {
      keyFits = new RegExp(map.keyPattern);
    } catch {
      return { rows: [], notes: [], why: `the map's keyPattern "${map.keyPattern}" is not a pattern that can be used` };
    }
  }
  const keyAt = schema.key.map((k) => cols.findIndex((c) => c.field === k)).filter((i) => i >= 0);
  // A figure column the map gives no unit for takes its field's own unit. That is the map-writer's meaning, and it is said.
  for (const c of cols)
    if (
      (c.f.type === "number" || c.f.type === "integer") &&
      !c.col.unit &&
      !c.col.unitWords &&
      (c.f.unit || c.f.units?.length === 1)
    )
      notes.push(
        `the map names no unit for ${c.col.heading ? `"${c.col.heading}"` : `column ${c.col.column}`}; its figures are taken as ${c.f.unit ?? c.f.units![0]}, the unit of ${c.field}`,
      );
  // A text table's columns are not a sheet's: only a workbook and a separated file have cells to name.
  const addressed = map.separator !== "fixed" && map.separator !== "spaces";
  const statedLabels = [...(map.stated?.rows ? [map.stated.rows] : []), ...Object.values(map.stated?.sums ?? {})].map(
    norm,
  );
  const rows: unknown[] = [];
  const badNumbers = new Map<string, { count: number; line: number; raw: string }>();
  let section: unknown;
  for (const l of lines.slice(start)) {
    if (!l.cells.some(Boolean)) continue;
    // A section line the map lists: one cell filled, its words one of the map's. It names the field for the rows under it.
    const only = l.cells.filter(Boolean);
    const named =
      map.sections && only.length === 1
        ? Object.entries(map.sections.values).find(([k]) => norm(k) === norm(only[0]))
        : undefined;
    if (map.sections && named) {
      section = cellValue(
        schema.fields.find((x) => x.name === map.sections!.field)!,
        { values: map.sections.values } as Col,
        only[0],
        pageNo,
      );
      continue;
    }
    const filled = at.filter((i) => (l.cells[i] ?? "") !== "").length;
    const keyed = keyAt.every((i) => (l.cells[at[i]] ?? "") !== "");
    // A line the map names as the file's own count or total is never a row, whatever it fills.
    if (statedLabels.some((label) => l.cells.some((x) => labelled(x, label)))) {
      notes.push(
        `line ${l.line} is not a row (it is the file's own count or total) and was passed over: "${l.cells.filter(Boolean).join(" | ").slice(0, 80)}"`,
      );
      continue;
    }
    // A row is a line that fills its key columns and at least one more mapped column. Anything else is named, never read.
    if (!keyed || filled < Math.min(2, cols.length)) {
      notes.push(
        `line ${l.line} is not a row (${!keyed ? "its key column is empty" : "only its key column is filled"}) and was passed over: "${l.cells.filter(Boolean).join(" | ").slice(0, 80)}"`,
      );
      continue;
    }
    if (keyFits && !keyAt.every((i) => keyFits!.test(l.cells[at[i]] ?? ""))) {
      notes.push(
        `line ${l.line} is not a row (its key cell does not fit the map's pattern) and was passed over: "${l.cells.filter(Boolean).join(" | ").slice(0, 80)}"`,
      );
      continue;
    }
    const row: Record<string, unknown> = {
      page: pageNo,
      ...shared,
      ...(map.sections && section !== undefined ? { [map.sections.field]: section } : {}),
    };
    // Each value with its cell: the column's place and the line, which in a workbook is the sheet's own row.
    cols.forEach((c, i) => {
      const v = cellValue(c.f, c.col, l.cells[at[i]] ?? "", pageNo);
      if (v !== undefined) {
        row[c.field] = addressed ? { ...(v as object), cell: addressOf(at[i] + 1, l.line) } : v;
        if ((c.f.type === "number" || c.f.type === "integer") && (v as { value: unknown }).value === null) {
          const cur = badNumbers.get(c.field);
          const raw = (v as { raw: string }).raw;
          if (cur) cur.count += 1;
          else badNumbers.set(c.field, { count: 1, line: l.line, raw });
        }
      }
    });
    if (map.counted)
      row[map.counted] = {
        value: rows.length + 1,
        unit: null,
        basis: "counted",
        raw: `row ${rows.length + 1} of the table`,
        page: pageNo,
      };
    rows.push(row);
  }
  for (const [field, { count, line, raw }] of badNumbers) {
    notes.push(
      `${field}: ${count} ${count === 1 ? "filled cell is not a number and is stored as none with its" : "filled cells are not numbers and are stored as none with their"} words kept (first: line ${line}, ${JSON.stringify(raw)})`,
    );
  }
  // WHAT THE FILE STATES ABOUT ITS OWN TABLE, CHECKED AGAINST WHAT WAS READ. The line is found by the label the map gives; the
  // figure is the one in the field's own column on that line, or else the first figure after the label. A total is never
  // used to fill a row: it is only compared, and a difference is said.
  const figureAfter = (cells: string[], label: string, column?: number): number | null => {
    const at2 = cells.findIndex((x) => labelled(x, label));
    if (at2 < 0) return null;
    if (column != null && cellNumber(cells[column] ?? "") != null) return cellNumber(cells[column]);
    const inCell = cells[at2]
      .slice(cells[at2].toLowerCase().indexOf(label.toLowerCase()) + label.length)
      .replace(/^[\s:=]+/, "");
    for (const x of [inCell, ...cells.slice(at2 + 1)]) {
      const n = cellNumber(x);
      if (n != null) return n;
    }
    return null;
  };
  const found = (label: string, column?: number): number | null | undefined => {
    const line = lines.slice(start).find((l) => l.cells.some((x) => labelled(x, label)));
    return line ? figureAfter(line.cells, label, column) : undefined;
  };
  let statedRows: number | null = null;
  if (map.stated?.rows) {
    const n = found(map.stated.rows);
    if (n === undefined)
      notes.push(
        `the map's count line "${map.stated.rows}" was not found under the table; the count of rows was not checked`,
      );
    else if (n === null) notes.push(`the line "${map.stated.rows}" gives no figure; the count of rows was not checked`);
    else statedRows = n;
  }
  for (const [field, label] of Object.entries(map.stated?.sums ?? {})) {
    const i = cols.findIndex((c) => c.field === field);
    const n = found(label, i >= 0 ? at[i] : undefined);
    if (n === undefined) {
      notes.push(
        `the map's total line "${label}" was not found under the table; the total of ${field} was not checked`,
      );
      continue;
    }
    if (n === null) {
      notes.push(`the line "${label}" gives no figure; the total of ${field} was not checked`);
      continue;
    }
    const values = (rows as Array<Record<string, { value?: unknown }>>).map((r) => r[field]?.value);
    const sum = Math.round(values.reduce((a: number, v) => a + (typeof v === "number" ? v : 0), 0) * 1e6) / 1e6;
    const without = values.filter((v) => typeof v !== "number").length;
    if (Math.abs(sum - n) <= 0.005)
      notes.push(`the file's total of ${field} ("${label}": ${n}) agrees with the ${rows.length} rows read`);
    else
      notes.push(
        `THE TOTAL DOES NOT AGREE: the file states ${n} for ${field} ("${label}") and the rows read add up to ${sum}${without ? `; ${without} row${without === 1 ? " has" : "s have"} no figure for it` : ""}. No row was changed`,
      );
  }
  return { rows, notes, statedRows };
}

const MAP_MODEL_NAME = "column map (no model)";

/** The map as a model: its one "call" is code. A page is never read alone: a map has no second opinion to give. */
export function mapModel(map: ColumnMap): Model {
  return {
    name: MAP_MODEL_NAME,
    firstStep: "Reading by the column map (no model)",
    async sandbox({ schema, pages, file }) {
      const t0 = Date.now();
      const got = readByMap(schema, parseMap(map, schema), pages, file.name);
      if (got.why) throw new Error(`The column map could not read "${file.name}": ${got.why}.`);
      const now = Math.floor(Date.now() / 1000);
      const files: SandboxFile[] = [
        { name: ROWS_FILE, text: got.rows.map((r) => JSON.stringify(r)).join("\n") },
        {
          name: REPORT_FILE,
          text: JSON.stringify({
            pages: pages.length,
            report_date: map.reportDate ?? null,
            stated_rows: got.statedRows ?? null,
            flagged_pages: [],
            ...(got.rows.length ? {} : { no_rows: true }),
            notes: got.notes,
            rounds: [
              {
                round: 1,
                started_at: now,
                ended_at: now,
                unparsed_lines: 0,
                pages_with_zero_rows: [],
                extracted_rows: got.rows.length,
                failures: 0,
              },
            ],
          }),
        },
        { name: PARSER_FILE, text: JSON.stringify(map, null, 1) },
      ];
      return { files, callMs: Date.now() - t0 };
    },
    async page() {
      return JSON.stringify({ no_rows: true });
    },
  };
}
