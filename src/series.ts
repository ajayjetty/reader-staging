/**
 * REPEATED REPORTS AS ONE TABLE OVER TIME. The same list read month after month gives, for each row's key, one reading per
 * date. This lays those readings out as a series: one row per key per date, every field typed, in the schema's units. It is
 * the shape analysis tools take: the key is the entity, the date is the time.
 *
 * What the series is, said exactly:
 *   - It is WHAT THE FILES STATED, date by date. A person's corrections are not in it: a correction says what is true now,
 *     not what a report of some month said. (The table of rows that show carries the corrections.)
 *   - The date is the day the document says it is as of; a document that states none has the day it was read.
 *   - A value a file did not state is not stated here either. Nothing is carried forward from the month before, and a month
 *     with no file is a month with no row. The gaps are reported (gapsOf); they are never filled.
 *   - Two readings of one key on one date (two files of one day, or one file that prints a row twice) are one row by the
 *     trust order, field by field, unless every reading is asked for.
 */
import type { Cell } from "./handback";
import type { Schema } from "./schema";
import type { Store } from "./store";
import { compareTrust } from "./trust";
import { convertUnit } from "./units";

type Reading = {
  id: number;
  row_key: string;
  doc_id: number;
  file: string;
  stated_source: string | null;
  source_kind: string | null;
  observed_on: string;
  dup: number;
  cells: Record<string, Cell>;
};
export type SeriesRow = {
  key: string;
  date: string;
  /** How many readings of this key on this date were put together. */ readings: number;
  /** The file of the first reading in trust order. */ file: string;
  cells: Record<string, Cell & { file?: string }>;
};
/**
 * A figure read when the field was stored in another unit (the schema has been changed since), in the field's unit of today,
 * where the unit table can convert it. Where it cannot, the figure is left as it was read, with its own unit beside it: it is
 * never relabelled. Pure.
 */
function inFieldUnit(cell: Cell, unit: string | undefined): Cell {
  if (!unit || typeof cell.value !== "number" || !cell.unit || cell.unit === unit) return cell;
  const c = convertUnit(cell.value, cell.unit, unit);
  return "value" in c ? { ...cell, value: c.value, unit } : cell;
}

export type SeriesOptions = {
  /** "one": one row per key per date, by the trust order (the default). "all": every reading its own row. */ sameDay?:
    "one" | "all";
};

function readings(store: Store, schema: Schema): Reading[] {
  return (
    store.db
      .prepare(
        "SELECT r.id, r.row_key, r.doc_id, d.name AS file, r.stated_source, r.source_kind, r.observed_on, r.dup, r.cells FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key IS NOT NULL AND r.superseded_at IS NULL ORDER BY r.row_key, r.observed_on, r.id",
      )
      .all(schema.name) as Array<Omit<Reading, "cells"> & { cells: string }>
  ).map((r) => ({ ...r, cells: JSON.parse(r.cells) as Record<string, Cell> }));
}

/** The series: one row per key per date (or per reading), oldest first within each key. */
export function seriesOf(store: Store, schema: Schema, opts: SeriesOptions = {}): SeriesRow[] {
  const groups = new Map<string, Reading[]>();
  for (const r of readings(store, schema)) {
    const g = `${r.row_key}\u001f${r.observed_on}`;
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const out: SeriesRow[] = [];
  for (const group of groups.values()) {
    // In trust order: the more trusted kind of source first; a row's first printing before its second; then the later read.
    const ordered = [...group].sort(
      (a, b) =>
        a.dup - b.dup ||
        compareTrust(
          schema,
          { readingId: a.id, docId: a.doc_id, observedOn: a.observed_on, sourceKind: a.source_kind },
          { readingId: b.id, docId: b.doc_id, observedOn: b.observed_on, sourceKind: b.source_kind },
        ),
    );
    const unitOf = new Map(schema.fields.map((f) => [f.name, f.unit]));
    if (opts.sameDay === "all") {
      for (const r of ordered)
        out.push({
          key: r.row_key,
          date: r.observed_on,
          readings: 1,
          file: r.file,
          cells: Object.fromEntries(
            Object.entries(r.cells).map(([k, c]) => [k, { ...inFieldUnit(c, unitOf.get(k)), file: r.file }]),
          ),
        });
      continue;
    }
    const cells: SeriesRow["cells"] = {};
    for (const f of schema.fields) {
      const from =
        ordered.find((r) => r.cells[f.name]?.value != null) ??
        ordered.find((r) => r.cells[f.name] && r.cells[f.name].raw !== "Not stated");
      cells[f.name] = from
        ? { ...inFieldUnit(from.cells[f.name], f.unit), file: from.file }
        : { value: null, unit: null, basis: null, raw: "Not stated", page: null };
    }
    out.push({
      key: ordered[0].row_key,
      date: ordered[0].observed_on,
      readings: ordered.length,
      file: ordered[0].file,
      cells,
    });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key) || a.date.localeCompare(b.date));
}

const csvCell = (v: unknown): string => {
  if (v == null) return "";
  const s = String(v);
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * The series as CSV. WIDE: one line per key per date, a column per field with its unit beside it. LONG: one line per key per
 * date per field, for tools that want that. Both give the date as `_date` and the key's own fields first.
 */
export function seriesCsv(schema: Schema, rows: SeriesRow[], shape: "wide" | "long" = "wide"): string {
  const keys = schema.key,
    rest = schema.fields.filter((f) => !keys.includes(f.name));
  const keyCells = (r: SeriesRow) => keys.map((k) => r.cells[k]?.value ?? "");
  if (shape === "long")
    return (
      [
        [...keys, "_date", "field", "value", "unit", "raw", "file"].join(","),
        ...rows.flatMap((r) =>
          rest.map((f) =>
            [
              ...keyCells(r),
              r.date,
              f.name,
              r.cells[f.name].value,
              r.cells[f.name].unit,
              r.cells[f.name].raw,
              r.cells[f.name].file ?? "",
            ]
              .map(csvCell)
              .join(","),
          ),
        ),
      ].join("\n") + "\n"
    );
  return (
    [
      [
        ...keys,
        "_date",
        ...rest.flatMap((f) => (f.type === "number" || f.type === "integer" ? [f.name, `${f.name}__unit`] : [f.name])),
        "_file",
        "_readings",
      ].join(","),
      ...rows.map((r) =>
        [
          ...keyCells(r),
          r.date,
          ...rest.flatMap((f) =>
            f.type === "number" || f.type === "integer"
              ? [r.cells[f.name].value, r.cells[f.name].unit]
              : [r.cells[f.name].value],
          ),
          r.file,
          r.readings,
        ]
          .map(csvCell)
          .join(","),
      ),
    ].join("\n") + "\n"
  );
}

/** How often a file is expected: the dates between the first and the last on file are worked out from it. Or the dates themselves. */
export type Expect = "month" | "quarter" | "week" | "day" | string[];

/** The dates expected from the first to the last, stepping from the first by the period named. Pure. */
export function expectedDates(first: string, last: string, every: Exclude<Expect, string[]>): string[] {
  const out: string[] = [];
  const d = new Date(`${first}T00:00:00Z`),
    day = d.getUTCDate();
  for (let i = 0; i < 5000; i++) {
    const at = new Date(d);
    if (every === "day") at.setUTCDate(d.getUTCDate() + i);
    else if (every === "week") at.setUTCDate(d.getUTCDate() + 7 * i);
    else {
      // A month or a quarter on from the same day of the month; a month too short for that day gives its last day.
      at.setUTCDate(1);
      at.setUTCMonth(d.getUTCMonth() + i * (every === "quarter" ? 3 : 1));
      at.setUTCDate(Math.min(day, new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate()));
    }
    const iso = at.toISOString().slice(0, 10);
    if (iso > last) break;
    out.push(iso);
  }
  return out;
}

export type Gaps = {
  /** Every date a file was read for. */ dates: string[];
  /** Dates a file was expected for and none was read. Empty unless the dates to expect were given. */ noFile: string[];
  /** For each key that is missing somewhere between its first and last date: the dates it is missing on. */ missing: Array<{
    key: string;
    first: string;
    last: string;
    absent: string[];
  }>;
  /** Keys that were in an earlier file and are not in the latest one. Gone, or left out: the files do not say which. */ notInLatest: string[];
  /** Keys seen for the first time in the latest file. */ newInLatest: string[];
};

/**
 * WHERE THE SERIES HAS HOLES. For each key, the dates between its first and last appearance on which no file states it.
 * A hole is reported, never filled: the item may have been out of the list that month, or the file may have been short.
 */
export function gapsOf(store: Store, schema: Schema, expect?: Expect): Gaps {
  const rows = seriesOf(store, schema);
  const dates = Array.from(new Set(rows.map((r) => r.date))).sort();
  const wanted =
    !expect || !dates.length
      ? []
      : Array.isArray(expect)
        ? expect
        : expectedDates(dates[0], dates[dates.length - 1], expect);
  const byKey = new Map<string, Set<string>>();
  for (const r of rows) byKey.set(r.key, (byKey.get(r.key) ?? new Set()).add(r.date));
  const missing: Gaps["missing"] = [],
    latest = dates[dates.length - 1];
  for (const [key, seen] of byKey) {
    const mine = Array.from(seen).sort(),
      first = mine[0],
      last = mine[mine.length - 1];
    const absent = dates.filter((d) => d > first && d < last && !seen.has(d));
    if (absent.length) missing.push({ key, first, last, absent });
  }
  return {
    dates,
    noFile: wanted.filter((d) => !dates.includes(d)).sort(),
    missing: missing.sort((a, b) => a.key.localeCompare(b.key)),
    notInLatest:
      dates.length > 1
        ? Array.from(byKey)
            .filter(([, s]) => !s.has(latest))
            .map(([k]) => k)
            .sort()
        : [],
    newInLatest:
      dates.length > 1
        ? Array.from(byKey)
            .filter(([, s]) => s.size === 1 && s.has(latest))
            .map(([k]) => k)
            .sort()
        : [],
  };
}

export type Change = {
  key: string;
  field: string;
  from: Cell["value"];
  to: Cell["value"];
  unit: string | null;
  /** For two figures in one unit: the difference, and the difference as a share of the first. */ by?: number;
  share?: number | null;
};
export type Diff = {
  from: string;
  to: string;
  appeared: string[];
  gone: string[];
  changed: Change[];
  unchanged: number;
};

/**
 * WHAT CHANGED BETWEEN TWO DATES: the keys that appeared, the keys no longer listed, and each field that states a different
 * value. A field stated on one date and not on the other is a change to or from "not stated", and is listed as such; it is
 * never counted as a change of figure.
 */
export function diffOf(store: Store, schema: Schema, from?: string, to?: string): Diff {
  const rows = seriesOf(store, schema);
  const dates = Array.from(new Set(rows.map((r) => r.date))).sort();
  if (dates.length < 2 && !(from && to))
    throw new Error(
      `Two dates are needed to compare, and ${dates.length ? `only ${dates[0]} has been read` : "nothing has been read"} for ${schema.name}.`,
    );
  const a = from ?? dates[dates.length - 2],
    b = to ?? dates[dates.length - 1];
  for (const d of [a, b])
    if (!dates.includes(d))
      throw new Error(`No file of ${d} has been read for ${schema.name}. The dates on file: ${dates.join(", ")}.`);
  const at = (d: string) => new Map(rows.filter((r) => r.date === d).map((r) => [r.key, r]));
  const before = at(a),
    after = at(b);
  const changed: Change[] = [];
  let unchanged = 0;
  for (const [key, was] of before) {
    const now = after.get(key);
    if (!now) continue;
    let any = false;
    for (const f of schema.fields) {
      const x = was.cells[f.name],
        y = now.cells[f.name];
      if (x.value === y.value && (x.unit ?? null) === (y.unit ?? null)) continue;
      any = true;
      const figures =
        typeof x.value === "number" && typeof y.value === "number" && (x.unit ?? null) === (y.unit ?? null);
      changed.push({
        key,
        field: f.name,
        from: x.value,
        to: y.value,
        unit: y.unit ?? x.unit ?? null,
        ...(figures
          ? {
              by: Math.round(((y.value as number) - (x.value as number)) * 1e6) / 1e6,
              share: x.value
                ? Math.round((((y.value as number) - (x.value as number)) / (x.value as number)) * 1e4) / 1e4
                : null,
            }
          : {}),
      });
    }
    if (!any) unchanged++;
  }
  return {
    from: a,
    to: b,
    appeared: Array.from(after.keys())
      .filter((k) => !before.has(k))
      .sort(),
    gone: Array.from(before.keys())
      .filter((k) => !after.has(k))
      .sort(),
    changed,
    unchanged,
  };
}
