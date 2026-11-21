/**
 * THE ROWS OUT: the schema's table as CSV or JSON. Every field keeps its companions beside it (unit, basis, raw, page, cell, file),
 * so a value never leaves without where it came from. `plain` gives the values alone.
 */
import type { Schema } from "./schema";

const csvCell = (v: unknown): string => {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // A cell that a spreadsheet would run as a formula is written as text.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function columnsOf(schema: Schema, plain = false): string[] {
  return [
    ...schema.fields.flatMap((f) =>
      plain
        ? [f.name]
        : [
            f.name,
            `${f.name}__unit`,
            `${f.name}__basis`,
            `${f.name}__raw`,
            `${f.name}__page`,
            `${f.name}__cell`,
            `${f.name}__file`,
            `${f.name}__by`,
          ],
    ),
    "_file",
    "_page",
    "_source",
    "_source_kind",
    "_observed_on",
    "_from_fallback",
    "_extras",
  ];
}

export function toCsv(schema: Schema, rows: Array<Record<string, unknown>>, plain = false): string {
  const cols = columnsOf(schema, plain);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}

/** JSON: each row with every field as {value, unit, basis, raw, page}, and where the row came from. */
export function toJson(schema: Schema, rows: Array<Record<string, unknown>>): string {
  return (
    JSON.stringify(
      rows.map((r) => ({
        ...Object.fromEntries(
          schema.fields.map((f) => [
            f.name,
            {
              value: r[f.name] ?? null,
              unit: r[`${f.name}__unit`] ?? null,
              basis: r[`${f.name}__basis`] ?? null,
              raw: r[`${f.name}__raw`] ?? "Not stated",
              page: r[`${f.name}__page`] ?? null,
              cell: r[`${f.name}__cell`] ?? null,
              file: r[`${f.name}__file`] ?? null,
              by: r[`${f.name}__by`] ?? null,
            },
          ]),
        ),
        _file: r._file,
        _page: r._page,
        _source: r._source,
        _source_kind: r._source_kind,
        _observed_on: r._observed_on,
        _from_fallback: r._from_fallback,
        _extras: r._extras,
      })),
      null,
      2,
    ) + "\n"
  );
}
