/**
 * THE HAND-BACK: what the model's parser writes for one document, and the check our code makes of it.
 *
 * Every value arrives as {value, unit, basis, raw, page}, already typed by the model. Our code checks the type against the
 * schema's field, converts a unit with the one unit table (units.ts) and never reads a word to decide anything. A fact no
 * field holds goes in `extras`, in the same shape. Missing is value null with raw "Not stated", never invented.
 *
 * NOTHING HERE REFUSES A FILE. A value not of its type is kept as none with its raw as printed, and flagged. A key the schema
 * does not name is kept among the extras, and flagged. Only a line that is not JSON at all cannot be kept, and it is named.
 *
 * Three files: rows.jsonl (one line per row), report.json (the loop's own report), parser.py (the program, kept per layout).
 */
import { z } from "zod";
import type { Field, Schema } from "./schema";
import { convertUnit, UNIT_TABLE } from "./units";

export const ROWS_FILE = "rows.jsonl";
export const REPORT_FILE = "report.json";
export const PARSER_FILE = "parser.py";
/** What a missing value's raw says. */
export const NOT_STATED = "Not stated";

/** One value as stored. `basis` says how to read the figure (a price's terms, or how exact a day is: month, quarter, year). */
export type Cell = {
  value: string | number | boolean | null;
  unit: string | null;
  basis: string | null;
  raw: string;
  page: number | null;
  /** For a value read from a sheet or a CSV: its cell, as a spreadsheet names it (D9). Not given for a value from a PDF. */ cell?: string;
};
export type Row = {
  /** The page the row is printed on. */ page: number | null;
  /** The source a multi-source document credits the row to, as printed; null when it names none. */ statedSource:
    string | null;
  cells: Record<string, Cell>;
  extras: Record<string, Cell>;
};

export const notStated = (): Cell => ({ value: null, unit: null, basis: null, raw: NOT_STATED, page: null });

/** A day, YYYY-MM-DD, that is a real day. Pure. */
function isIsoDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const pageOf = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x > 0 ? x : null);
const strOrNull = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const plain = (v: unknown): string => (typeof v === "string" ? `"${v}"` : (JSON.stringify(v) ?? "nothing"));
type ValueIn = { value?: unknown; unit?: unknown; basis?: unknown; raw?: unknown; page?: unknown };
const rawIn = (x: ValueIn): string =>
  typeof x.raw === "string" && x.raw
    ? x.raw
    : x.value != null
      ? typeof x.value === "string"
        ? x.value
        : JSON.stringify(x.value)
      : NOT_STATED;

/**
 * A BARE VALUE IS THAT VALUE: where the hand-back gives a field as plain text, a number, yes or no, or nothing, instead of its
 * {value, raw, ...} object, it is taken as that value, its raw the same text, read on its line's page, and then checked by
 * the field's type like any other. Nothing about it is guessed: no unit or basis is added. Pure.
 */
function asValue(x: unknown, linePage: number | null): ValueIn | undefined {
  if (x === undefined) return undefined;
  if (x !== null && typeof x === "object" && !Array.isArray(x)) return x as ValueIn;
  if (x === null) return { value: null };
  if (typeof x === "string" || typeof x === "number" || typeof x === "boolean")
    return { value: x, raw: String(x), page: linePage };
  return { value: null, raw: JSON.stringify(x), page: linePage };
}

/** A value of the field's type, or why it is not. Pure. */
function typed(f: Field, v: unknown): { value: Cell["value"] } | { why: string } {
  switch (f.type) {
    case "text":
      return typeof v === "string" && v.trim() ? { value: v.trim() } : { why: "not words" };
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? { value: v } : { why: "not a number" };
    case "integer":
      return typeof v === "number" && Number.isInteger(v) ? { value: v } : { why: "not a whole number" };
    case "boolean":
      return typeof v === "boolean" ? { value: v } : { why: "not true or false" };
    case "date":
      return isIsoDay(v) ? { value: v } : { why: "not a day, YYYY-MM-DD" };
    case "email": {
      const e = typeof v === "string" ? v.trim().toLowerCase() : "";
      return z.string().email().max(320).safeParse(e).success ? { value: e } : { why: "not an email address" };
    }
    case "enum":
      return typeof v === "string" && f.values!.includes(v)
        ? { value: v }
        : { why: `not one of ${f.values!.join(", ")}` };
  }
}

/**
 * ONE VALUE CHECKED AGAINST ITS FIELD. Of its type: stored, a number in the field's unit (converted by the table when it was
 * printed in another unit of the same measure; the raw keeps what was printed, so a conversion is no flag). Not of its type, or in a unit that cannot be
 * converted: stored as none with its raw, and flagged. Pure.
 */
/**
 * A VALUE TYPED BY A PERSON (at the command, in the web screen), as its field's type: a number for a number field, true or
 * false for yes or no, nothing for "none". Words that are not of the type are left as they are, so the check refuses them with
 * its own reason instead of this guessing what was meant. Pure.
 */
export function valueFromText(f: Field, text: string): string | number | boolean | null {
  const t = text.trim();
  if (!t || t.toLowerCase() === "none") return null;
  if (f.type === "number" || f.type === "integer") {
    const n = Number(t.replace(/,/g, ""));
    return Number.isFinite(n) ? n : t;
  }
  if (f.type === "boolean") return /^(yes|true|y)$/i.test(t) ? true : /^(no|false|n)$/i.test(t) ? false : t;
  return t;
}

/** A cell's address as a spreadsheet names it: one to three letters, then the row. Anything else is not kept. Pure. */
export const cellAddress = (x: unknown): string | undefined =>
  typeof x === "string" && /^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(x.trim().toUpperCase())
    ? x.trim().toUpperCase()
    : undefined;
/** The column's letters for its place, counted from 1 (1 is A, 27 is AA), with the row. Pure. */
export function addressOf(column: number, row: number): string {
  let letters = "";
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26))
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return `${letters}${row}`;
}

export function checkCell(f: Field, given: unknown, linePage: number | null, where: string, flags: string[]): Cell {
  const out = checkTyped(f, given, linePage, where, flags);
  // The cell it was read from goes with the value whatever became of the value: a figure kept as words still has its place.
  const at =
    given !== null && typeof given === "object" && !Array.isArray(given)
      ? cellAddress((given as { cell?: unknown }).cell)
      : undefined;
  return at && out.raw !== NOT_STATED ? { ...out, cell: at } : out;
}

function checkTyped(f: Field, given: unknown, linePage: number | null, where: string, flags: string[]): Cell {
  const x = asValue(given, linePage);
  if (x === undefined) return notStated();
  const raw = rawIn(x),
    page = pageOf(x.page) ?? (x.value != null || (typeof x.raw === "string" && x.raw !== NOT_STATED) ? linePage : null);
  const basis = strOrNull(x.basis);
  const none = (why: string): Cell => {
    flags.push(`${where}: ${f.name} ${plain(x.value)} is ${why}; stored as none with its raw "${raw}"`);
    return { value: null, unit: null, basis, raw, page };
  };
  if (x.value === null || x.value === undefined)
    return { value: null, unit: null, basis, raw, page: raw === NOT_STATED ? null : page };
  const t = typed(f, x.value);
  if ("why" in t) return none(t.why);
  // A verbatim field is its printed words. The model says which words; code stores them whole.
  if (f.verbatim && raw !== NOT_STATED && raw.trim()) return { value: raw.trim(), unit: null, basis, raw, page };
  if (f.type !== "number" && f.type !== "integer") return { value: t.value, unit: null, basis, raw, page };
  // A number's unit: the field's own, one it may also be stored in, or one the table converts to the field's.
  const unit = strOrNull(x.unit);
  const allowed = new Set([...(f.unit ? [f.unit] : []), ...(f.units ?? [])]);
  if (!allowed.size) return { value: t.value, unit, basis, raw, page };
  if (unit == null) return none(`a figure with no unit (the field wants ${Array.from(allowed).join(" or ")})`);
  if (allowed.has(unit)) return { value: t.value, unit, basis, raw, page };
  if (f.unit && UNIT_TABLE[unit] && UNIT_TABLE[f.unit]) {
    const c = convertUnit(t.value as number, unit, f.unit);
    if ("value" in c) {
      const value = f.type === "integer" ? Math.round(c.value) : c.value;
      if (f.type === "integer" && value !== c.value)
        return none(`${c.value} ${f.unit} once converted from ${unit}, not a whole number`);
      return { value, unit: f.unit, basis, raw, page };
    }
    return none(`in ${unit}, not converted: ${c.why}`);
  }
  return none(`in "${unit}", which is not ${Array.from(allowed).join(" or ")} and is not converted`);
}

/** An extra, kept in the value's shape whatever it is: never checked by its key. Pure. */
function extraCell(given: unknown, linePage: number | null): Cell {
  const x = asValue(given, linePage) ?? { value: null };
  const v = x.value;
  const value = typeof v === "number" || typeof v === "string" || typeof v === "boolean" ? v : null;
  return {
    value,
    unit: strOrNull(x.unit),
    basis: strOrNull(x.basis),
    raw: rawIn(x),
    page: pageOf(x.page) ?? (value != null ? linePage : null),
  };
}

/** The keys of a line that are not fields. */
const LINE_KEYS = new Set(["page", "extras", "source"]);

/** ONE LINE MADE THE STORED SHAPE, NEVER REFUSED (see the top). Pure. */
export function storedRow(schema: Schema, o: Record<string, unknown>, where: string, flags: string[]): Row {
  const page = pageOf(o.page);
  if (page == null) flags.push(`${where}: its page ${plain(o.page)} is not a page number; kept with no page`);
  const at = page != null ? `page ${page}, ${where}` : where;
  const cells: Record<string, Cell> = {};
  for (const f of schema.fields) cells[f.name] = checkCell(f, o[f.name], page, at, flags);
  // A list value whose printed words are only part of another field's words may have been worked out from them. It is kept,
  // because code does not decide what words mean, and flagged, because a person should look.
  for (const f of schema.fields) {
    const c = cells[f.name];
    if (f.type !== "enum" || c.value == null || c.raw === NOT_STATED) continue;
    const words = c.raw.trim().toLowerCase();
    // The listed value printed as itself (a "tool" column beside "Flaring tool kit") is the file's own word for it.
    if (words === String(c.value).toLowerCase()) continue;
    const from = schema.fields.find((g) => {
      const other = cells[g.name].raw.trim().toLowerCase();
      return g.type === "text" && words && other !== words && other.includes(words);
    });
    if (from)
      flags.push(
        `${at}: ${f.name} "${String(c.value)}" rests on the words "${c.raw}", which are part of ${from.name}; check that the file itself states it`,
      );
  }
  const extras: Record<string, Cell> = {};
  if (o.extras && typeof o.extras === "object" && !Array.isArray(o.extras))
    for (const [k, e] of Object.entries(o.extras as Record<string, unknown>)) extras[k] = extraCell(e, page);
  else if (o.extras != null)
    extras.unread_extras = { value: null, unit: null, basis: null, raw: JSON.stringify(o.extras), page };
  const names = new Set(schema.fields.map((f) => f.name));
  for (const [k, e] of Object.entries(o)) {
    if (LINE_KEYS.has(k) || names.has(k)) continue;
    flags.push(`${at}: "${k}" is no field of the schema; kept among the row's extras`);
    if (!(k in extras)) extras[k] = extraCell(e, page);
  }
  return { page, statedSource: strOrNull(asValue(o.source, page)?.value ?? null), cells, extras };
}

/** A row's key: its key fields' values, joined. Null when any key field is not stated (such a row is never merged with another). Pure. */
export function keyOf(schema: Schema, row: Row): string | null {
  const parts: string[] = [];
  for (const k of schema.key) {
    const v = row.cells[k]?.value;
    if (v == null) return null;
    parts.push(typeof v === "string" ? v.trim().toLowerCase() : String(v));
  }
  return parts.join("\u001f");
}

export type Round = {
  round: number;
  started_at: number | null;
  ended_at: number | null;
  unparsed_lines: number | null;
  pages_with_zero_rows: number[];
  extracted_rows: number | null;
  failures: number | null;
};
export type Report = {
  pages: number | null;
  stated_rows: number | null;
  /** The day the document says it is as of, YYYY-MM-DD; none when it states none (the day it was read is used then). */ report_date:
    string | null;
  rounds: Round[];
  flagged_pages: number[];
  no_rows: boolean;
};

const whole0 = z.number().int().nonnegative();
const pageNo = z.number().int().positive();
const seconds = z.number().nonnegative();
const ROUND_READ = {
  round: pageNo,
  started_at: seconds,
  ended_at: seconds,
  unparsed_lines: whole0,
  pages_with_zero_rows: z.array(pageNo),
  extracted_rows: whole0,
  failures: whole0,
} as const;
const REPORT_READ = {
  pages: pageNo,
  stated_rows: whole0,
  report_date: z.string().refine(isIsoDay),
  flagged_pages: z.array(pageNo),
  no_rows: z.boolean(),
} as const;

/** One object's keys we read, each of its type or none (flagged); the rest named. Pure. */
function fieldsRead<K extends string>(
  o: Record<string, unknown>,
  read: Record<K, z.ZodTypeAny>,
  where: string,
  flags: string[],
  optional: ReadonlySet<string>,
): Record<K, unknown> {
  const out = {} as Record<K, unknown>;
  for (const k of Object.keys(read) as K[]) {
    const x = o[k];
    if (x === undefined || x === null) {
      out[k] = null;
      if (!optional.has(k)) flags.push(`${where}: "${k}" is not given; taken as none`);
      continue;
    }
    const ok = read[k].safeParse(x);
    if (ok.success) out[k] = ok.data;
    else {
      out[k] = null;
      flags.push(`${where}: "${k}" ${JSON.stringify(x)} is not of its type; taken as none`);
    }
  }
  const more = Object.keys(o).filter((k) => !(k in read) && k !== "rounds" && k !== "notes");
  if (more.length)
    flags.push(`${where} carried keys not read: ${more.map((k) => `${k} = ${JSON.stringify(o[k])}`).join("; ")}`);
  return out;
}

/**
 * report.json, READ FIELD BY FIELD, NEVER REFUSED: each key we read is taken when it is of its type; one missing or of another
 * type is taken as none and flagged; every key we do not read is named. A report that cannot be read at all is the report of
 * none. Pure.
 */
export function readReport(text: string | null, flags: string[]): Report {
  let o: unknown = null;
  if (text == null) flags.push(`${REPORT_FILE} was not handed back; the read is taken with no report`);
  else {
    try {
      o = JSON.parse(text);
    } catch {
      flags.push(`${REPORT_FILE} is not whole JSON; the read is taken with no report`);
    }
  }
  const top = (o && typeof o === "object" && !Array.isArray(o) ? o : {}) as Record<string, unknown>;
  const r = fieldsRead(
    top,
    REPORT_READ,
    REPORT_FILE,
    o == null ? [] : flags,
    new Set(["no_rows", "report_date", "stated_rows"]),
  );
  const rounds: Round[] = [];
  if (Array.isArray(top.rounds))
    top.rounds.forEach((x, i) => {
      const ro = (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
      const f = fieldsRead(ro, ROUND_READ, `${REPORT_FILE} round ${i + 1}`, flags, new Set());
      rounds.push({
        round: (f.round as number | null) ?? i + 1,
        started_at: f.started_at as number | null,
        ended_at: f.ended_at as number | null,
        unparsed_lines: f.unparsed_lines as number | null,
        pages_with_zero_rows: (f.pages_with_zero_rows as number[] | null) ?? [],
        extracted_rows: f.extracted_rows as number | null,
        failures: f.failures as number | null,
      });
    });
  else if (o != null) flags.push(`${REPORT_FILE}: "rounds" is not a list; no round is on the run`);
  // What the reader of the file wanted said about the read (a line it passed over): each is a flag.
  if (Array.isArray(top.notes)) for (const n of top.notes) if (typeof n === "string" && n) flags.push(n);
  return {
    pages: r.pages as number | null,
    stated_rows: r.stated_rows as number | null,
    report_date: r.report_date as string | null,
    rounds,
    flagged_pages: (r.flagged_pages as number[] | null) ?? [],
    no_rows: r.no_rows === true,
  };
}

/** A line that is not whole JSON: its file and line number (it cannot be placed on a page). Named on the run, never fatal. */
export type LineRefused = { file: string; line: number; why: string };
export type HandBack = { rows: Row[]; report: Report; refused: LineRefused[]; flags: string[] };

/** JSON lines made rows; a line that is not a JSON object is named. Pure. */
export function rowsOfLines(
  schema: Schema,
  file: string,
  text: string,
  flags: string[],
  forcePage?: number,
): { rows: Row[]; refused: LineRefused[] } {
  const rows: Row[] = [],
    refused: LineRefused[] = [];
  text.split("\n").forEach((l, i) => {
    if (!l.trim()) return;
    let v: unknown;
    try {
      v = JSON.parse(l);
    } catch {
      refused.push({ file, line: i + 1, why: "not whole JSON" });
      return;
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      refused.push({ file, line: i + 1, why: "not a JSON object" });
      return;
    }
    const o = forcePage ? { ...(v as Record<string, unknown>), page: forcePage } : (v as Record<string, unknown>);
    rows.push(storedRow(schema, o, `${file} line ${i + 1}`, flags));
  });
  return { rows, refused };
}

/** The files read: the rows and the report. Nothing here refuses the file: what cannot be read is flagged. Pure. */
export function checkHandBack(schema: Schema, files: { rows: string | null; report: string | null }): HandBack {
  const flags: string[] = [];
  const report = readReport(files.report, flags);
  if (files.rows == null) flags.push(`${ROWS_FILE} was not handed back`);
  const got = rowsOfLines(schema, ROWS_FILE, files.rows ?? "", flags);
  for (const r of got.refused)
    flags.push(`${r.file} line ${r.line} is ${r.why}; it could not be read, so nothing of it is stored`);
  return { rows: got.rows, report, refused: got.refused, flags };
}
