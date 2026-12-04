/**
 * MADE-UP DOCUMENTS WITH THEIR ANSWER KEYS, FROM ONE DESCRIPTION. A spec says what the document holds (items, in the units and
 * words it prints them in) and how it is laid out. The file and the key are both made from that one spec, so the key cannot
 * drift from the file. Every name and figure in every spec is invented.
 *
 * The check a spec must pass (selfCheck): the words each stated value is printed as are found in the text Reader itself
 * extracts from the finished file. A value that was meant to be on the page and is not there fails the spec.
 */
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { loadSchema } from "../../src/schema";
import type { KeyValue } from "../../src/score";
import { fileText } from "../../src/text";
import { convertUnit } from "../../src/units";

/** A value as the document holds it: typed; null when the document does not state it; {printed} for words where a value would go. */
export type Held = string | number | boolean | null | { printed: string };
export type Item = Record<string, Held>;
export type Column = {
  head: string;
  field: string;
  /** How the value is printed. Default: the value as it is. */ as?: (v: string | number | boolean) => string;
  /** The unit the number is printed in, when it is not the schema field's own (the key holds it converted). */ printedUnit?: string;
  /** What a user would put in a column map for this column, beyond its heading (unit words, the words for yes and no, the date's format). */ map?: Record<
    string,
    unknown
  >;
};
export type Format = "pdf-table" | "pdf-blocks" | "xlsx" | "csv" | "txt";
export type Spec = {
  id: string;
  schema: string;
  layout: string;
  format: Format;
  /** Lines at the top. */ title: string[];
  /** Facts printed once at the top and true of every row (an invoice's number and date): the label, the field, the value. */ shared?: Array<{
    label: string;
    field: string;
    value: Held;
    as?: Column["as"];
    map?: Record<string, unknown>;
  }>;
  columns: Column[];
  items: Item[];
  /** A field the document does not print but a reader is told to count from 1 down the rows (a line number). */ counted?: string;
  opts?: {
    /** Rows on a PDF page. */ perPage?: number;
    /** What an empty cell shows. */ blank?: string;
    /** CSV separator. */ sep?: string;
    /** Rows above the headings in a sheet, beyond the title. */ padRows?: number;
    /** Lines that are not rows: put after the row of that index (a subtotal, a note). */ noise?: Array<{
      after: number;
      text: string;
    }>;
    /** A line at the foot. */ foot?: string;
    /** No heading row at all. */ noHeadings?: boolean;
    /** Section rows in a sheet: a title before the row of that index. */ sections?: Array<{
      before: number;
      text: string;
    }>;
  };
};

const isPrinted = (v: Held): v is { printed: string } => v !== null && typeof v === "object";
const shown = (v: Held, as: Column["as"], blank: string): string =>
  v === null ? blank : isPrinted(v) ? v.printed : as ? as(v) : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);

/** The answer key's rows for a spec: each value as Reader should store it. Pure. */
export function keyRows(spec: Spec): Array<Record<string, KeyValue>> {
  const schema = loadSchema(spec.schema);
  const stored = (field: string, v: Held, printedUnit?: string): KeyValue => {
    if (v === null || isPrinted(v)) return v;
    const f = schema.fields.find((x) => x.name === field);
    if (!f) throw new Error(`${spec.id}: "${field}" is no field of ${spec.schema}`);
    if (typeof v === "number" && printedUnit && f.unit && printedUnit !== f.unit) {
      const c = convertUnit(v, printedUnit, f.unit);
      if ("why" in c) throw new Error(`${spec.id}: ${c.why}`);
      return c.value;
    }
    return v;
  };
  return spec.items.map((it, i) => {
    const row: Record<string, KeyValue> = {};
    for (const f of schema.fields) row[f.name] = null;
    if (spec.counted) row[spec.counted] = i + 1;
    for (const s of spec.shared ?? []) row[s.field] = stored(s.field, s.value);
    for (const c of spec.columns) row[c.field] = stored(c.field, it[c.field] ?? null, c.printedUnit);
    return row;
  });
}

/** The words every stated value is printed as: what selfCheck looks for in the finished file. */
function printedWords(spec: Spec): string[] {
  const out: string[] = [];
  for (const s of spec.shared ?? []) if (s.value !== null) out.push(shown(s.value, s.as, ""));
  for (const it of spec.items)
    for (const c of spec.columns) {
      const v = it[c.field] ?? null;
      if (v !== null) out.push(shown(v, c.as, ""));
    }
  return out.filter(Boolean);
}

const finish = (doc: PDFKit.PDFDocument, path: string) =>
  new Promise<void>((ok, bad) => {
    const s = createWriteStream(path);
    s.on("finish", ok);
    s.on("error", bad);
    doc.pipe(s);
    doc.end();
  });
const cellsOf = (spec: Spec, it: Item) =>
  spec.columns.map((c) => shown(it[c.field] ?? null, c.as, spec.opts?.blank ?? ""));
const sharedLines = (spec: Spec) => (spec.shared ?? []).map((s) => `${s.label}: ${shown(s.value, s.as, "")}`);

async function write(given: Spec, path: string): Promise<void> {
  // A CSV has no title block: what is true of every row is a column of its own, the same on every line, as an export writes it.
  const spec: Spec =
    given.format !== "csv"
      ? given
      : {
          ...given,
          shared: [],
          columns: [
            ...(given.shared ?? []).map((s) => ({
              head: s.label.toLowerCase().replace(/ /g, "_"),
              field: s.field,
              as: s.as,
            })),
            ...given.columns,
          ],
          items: given.items.map((it) => ({
            ...Object.fromEntries((given.shared ?? []).map((s) => [s.field, s.value])),
            ...it,
          })),
        };
  const o = spec.opts ?? {};
  const noiseAfter = (i: number) => (o.noise ?? []).filter((n) => n.after === i).map((n) => n.text);
  if (spec.format === "csv" || spec.format === "txt") {
    const sep = spec.format === "txt" ? "   " : (o.sep ?? ",");
    const q = (x: string) =>
      spec.format === "csv" && (x.includes(sep) || x.includes('"')) ? `"${x.replace(/"/g, '""')}"` : x;
    const widths = spec.columns.map((c, i) =>
      Math.max(c.head.length, ...spec.items.map((it) => cellsOf(spec, it)[i].length)),
    );
    const rowOf = (cells: string[]) =>
      spec.format === "txt"
        ? cells
            .map((x, i) => x.padEnd(widths[i]))
            .join(sep)
            .trimEnd()
        : cells.map(q).join(sep);
    const lines = spec.format === "txt" ? [...spec.title, ...sharedLines(spec), ""] : [];
    if (!o.noHeadings) lines.push(rowOf(spec.columns.map((c) => c.head)));
    spec.items.forEach((it, i) => {
      lines.push(rowOf(cellsOf(spec, it)), ...noiseAfter(i));
    });
    if (o.foot) lines.push(o.foot);
    writeFileSync(path, lines.join("\n") + "\n");
    return;
  }
  if (spec.format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const s = wb.addWorksheet("Sheet1");
    for (const t of [...spec.title, ...sharedLines(spec)]) s.addRow([t]);
    for (let i = 0; i < (o.padRows ?? 1); i++) s.addRow([]);
    if (!o.noHeadings) s.addRow(spec.columns.map((c) => c.head));
    spec.items.forEach((it, i) => {
      for (const sec of (o.sections ?? []).filter((x) => x.before === i)) s.addRow([sec.text]);
      // A number is put in the sheet as a number when it prints as itself; anything formatted is put as its printed text.
      s.addRow(
        spec.columns.map((c) => {
          const v = it[c.field] ?? null;
          const text = shown(v, c.as, o.blank ?? "");
          return typeof v === "number" && text === String(v) ? v : text;
        }),
      );
      for (const n of noiseAfter(i)) s.addRow(["", n]);
    });
    if (o.foot) s.addRow([o.foot]);
    await wb.xlsx.writeFile(path);
    return;
  }
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  const perPage = o.perPage ?? (spec.format === "pdf-blocks" ? 5 : 14);
  const pages = Math.max(1, Math.ceil(spec.items.length / perPage));
  const width = 516 / spec.columns.length;
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    let y = 48;
    doc.fontSize(13).text(spec.title[0], 48, y, { lineBreak: false });
    y += 20;
    doc.fontSize(9);
    for (const t of [...spec.title.slice(1), ...(p === 0 ? sharedLines(spec) : [])]) {
      doc.text(t, 48, y, { lineBreak: false });
      y += 13;
    }
    y += 8;
    doc.fontSize(8);
    if (spec.format === "pdf-table" && !o.noHeadings) {
      spec.columns.forEach((c, i) => doc.text(c.head, 48 + i * width, y, { lineBreak: false }));
      y += 14;
    }
    spec.items.slice(p * perPage, (p + 1) * perPage).forEach((it, k) => {
      const i = p * perPage + k,
        cells = cellsOf(spec, it);
      if (spec.format === "pdf-table") {
        cells.forEach((x, j) => doc.text(x || " ", 48 + j * width, y, { lineBreak: false }));
        y += 14;
      } else {
        spec.columns.forEach((c, j) => {
          if (cells[j]) {
            doc.text(`${c.head}: ${cells[j]}`, 48 + (j % 2) * 258, y + Math.floor(j / 2) * 12, { lineBreak: false });
          }
        });
        y += Math.ceil(spec.columns.length / 2) * 12 + 10;
      }
      for (const n of noiseAfter(i)) {
        doc.text(n, 60, y, { lineBreak: false });
        y += 14;
      }
    });
    if (o.foot) doc.text(`${o.foot} Page ${p + 1} of ${pages}`, 48, 730, { lineBreak: false });
  }
  await finish(doc, path);
}

const EXT: Record<Format, string> = { "pdf-table": "pdf", "pdf-blocks": "pdf", xlsx: "xlsx", csv: "csv", txt: "txt" };

/** The stated values whose printed words are not in the finished file's text, as Reader extracts it. Empty when the spec is sound. */
export async function selfCheck(spec: Spec, path: string): Promise<string[]> {
  const { readFileSync } = await import("node:fs");
  const { text } = await fileText(path, readFileSync(path));
  const flat = text.replace(/\s+/g, " ");
  return printedWords(spec).filter((w) => !flat.includes(w.replace(/\s+/g, " ")));
}

/**
 * THE COLUMN MAP A USER WOULD WRITE for this document (src/mapread.ts): each heading with its field, and what the column's
 * `map` hint says. Null for a PDF, which a column map cannot read. It is written from the spec's headings, not from its
 * values, as a person would write it from looking at the file.
 */
export function mapOf(spec: Spec): Record<string, unknown> | null {
  if (spec.format === "pdf-table" || spec.format === "pdf-blocks") return null;
  const o = spec.opts ?? {},
    csv = spec.format === "csv";
  const sharedCols = csv
    ? (spec.shared ?? []).map((s) => ({
        head: s.label.toLowerCase().replace(/ /g, "_"),
        field: s.field,
        map: s.map,
        printedUnit: undefined as string | undefined,
      }))
    : [];
  const cols = [...sharedCols, ...spec.columns];
  const columns: Record<string, unknown> = {};
  cols.forEach((c, i) => {
    const more = {
      ...(c.printedUnit && !(c.map && "unitWords" in c.map) ? { unit: c.printedUnit } : {}),
      ...(c.map ?? (spec.items.some((it) => typeof it[c.field] === "boolean") ? { yes: ["Yes"], no: ["No"] } : {})),
    };
    columns[c.field] = o.noHeadings
      ? { column: i + 1, ...more }
      : Object.keys(more).length
        ? { heading: c.head, ...more }
        : c.head;
  });
  const map: Record<string, unknown> = { schema: spec.schema, columns };
  if (csv && o.sep && o.sep !== ",") map.separator = o.sep;
  if (spec.format === "txt") map.separator = o.noHeadings ? "spaces" : "fixed";
  if (!csv && spec.shared?.length)
    map.shared = Object.fromEntries(spec.shared.map((s) => [s.field, s.map ? { label: s.label, ...s.map } : s.label]));
  // With no headings, the table starts under the title block: its lines, then the padding rows of a sheet or the blank line of a text file.
  if (o.noHeadings && !csv)
    map.firstRow = spec.title.length + (spec.shared?.length ?? 0) + (spec.format === "xlsx" ? (o.padRows ?? 1) : 1) + 1;
  if (spec.counted) map.counted = spec.counted;
  return map;
}

/** The unit the document prints for each column that has one to print: in its heading. With no headings there is none, and the key says so. */
function unitsOf(spec: Spec): Record<string, string | null> {
  return Object.fromEntries(
    spec.columns.flatMap((c) => {
      const unit = (c.map as { unit?: string } | undefined)?.unit;
      return unit ? [[c.field, spec.opts?.noHeadings ? null : unit]] : [];
    }),
  );
}

/** One golden case made in its folder: the document (left as it is when already there, unless forced) and its case.json. */
export async function makeCase(
  root: string,
  spec: Spec,
  force = false,
): Promise<{ dir: string; file: string; notFound: string[] }> {
  const dir = join(root, `${spec.id}-${spec.layout}`),
    name = `document.${EXT[spec.format]}`,
    file = join(dir, name);
  mkdirSync(dir, { recursive: true });
  if (force || !existsSync(file)) await write(spec, file);
  writeFileSync(
    join(dir, "case.json"),
    JSON.stringify(
      {
        id: spec.id,
        schema: spec.schema,
        file: name,
        layout: spec.layout,
        ...(mapOf(spec) ? { map: mapOf(spec) } : {}),
        ...(Object.keys(unitsOf(spec)).length ? { units: unitsOf(spec) } : {}),
        rows: keyRows(spec),
      },
      null,
      1,
    ) + "\n",
  );
  return { dir, file, notFound: await selfCheck(spec, file) };
}
