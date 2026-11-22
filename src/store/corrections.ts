/**
 * WHAT A PERSON CHANGES: a correction, a confirmation, the settling of a disagreement, a note, and taking one back.
 * Each is a row in corrections (or comments) with who, why and when. No reading is ever changed by a person.
 *
 * Part of the store: these run SQL through the store's own connection and are reached only through the Store class.
 */
import { checkCell, NOT_STATED, type Cell } from "../handback";
import { type Schema } from "../schema";
import type { Store } from "../store";
import { COMMENT_MOST, q, type By } from "./shared";
import { projection } from "./save";

/**
 * A PERSON CORRECTS A VALUE. The value is checked against its field like any other (a price must be a number in a unit the
 * field takes); one that does not fit is refused with the reason. A figure given with no unit keeps the unit that shows: the
 * person is putting the figure right, not the unit. The correction is kept with who made it, when and why,
 * and what was showing before. No reading is changed. Returns the correction's number, for undoing it.
 */
export function correct(
  s: Store,
  schema: Schema,
  rowKey: string,
  field: string,
  given: { value: unknown; unit?: string | null; basis?: string | null },
  by: By = {},
): number {
  return fix(s, "correct", schema, rowKey, field, given, by);
}

/** A PERSON CONFIRMS THE VALUE THAT SHOWS ("I checked this"). It is marked for as long as that same value shows. */
export function confirm(s: Store, schema: Schema, rowKey: string, field: string, by: By = {}): number {
  return fix(s, "confirm", schema, rowKey, field, null, by);
}

/**
 * A PERSON SETTLES A DISAGREEMENT by choosing which file's value shows: the one stated by the named file (and, for a file
 * that prints the row twice, by the named source inside it). The choice is kept with who, when and why, and with the values
 * it was chosen over, so that a value no file had stated at the time is not counted as settled by it. It can be undone.
 */
export function settle(
  s: Store,
  schema: Schema,
  rowKey: string,
  field: string,
  pick: { file: string; source?: string | null },
  by: By = {},
): number {
  s.ensureTable(schema);
  const key = rowKey.trim().toLowerCase();
  if (!schema.fields.some((x) => x.name === field)) throw new Error(`"${field}" is no field of ${schema.name}.`);
  const readings = s.db
    .prepare(
      "SELECT r.stated_source, r.cells, d.name AS file FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key = ? AND r.superseded_at IS NULL AND r.forgotten_at IS NULL ORDER BY r.id",
    )
    .all(schema.name, key) as Array<{ stated_source: string | null; cells: string; file: string }>;
  if (!readings.length) throw new Error(`There is no row "${rowKey}" in ${s.tableOf(schema)}.`);
  const stating = readings
    .map((r) => ({
      file: r.file,
      source: r.stated_source,
      cell: (JSON.parse(r.cells) as Record<string, Cell>)[field],
    }))
    .filter((r) => r.cell?.value != null);
  const chosen = stating.find((r) => r.file === pick.file && (pick.source == null || r.source === pick.source));
  if (!chosen)
    throw new Error(
      `"${pick.file}"${pick.source ? ` (${pick.source})` : ""} states no ${field} for "${rowKey}". The files that do: ${Array.from(new Set(stating.map((r) => `${r.file}${r.source ? ` (${r.source})` : ""}`))).join(", ") || "none"}.`,
    );
  const over = stating
    .filter((r) => r.cell.value !== chosen.cell.value || (r.cell.unit ?? null) !== (chosen.cell.unit ?? null))
    .map((r) => ({ value: r.cell.value, unit: r.cell.unit ?? null }));
  if (!over.length)
    throw new Error(
      `Every file that states ${field} for "${rowKey}" states the same value; there is nothing to settle.`,
    );
  const row = s.db.prepare(`SELECT * FROM ${q(s.tableOf(schema))} WHERE _key = ?`).get(key) as Record<string, unknown>;
  const showing = {
    value: row[field] ?? null,
    unit: row[`${field}__unit`] ?? null,
    basis: row[`${field}__basis`] ?? null,
    raw: row[`${field}__raw`] ?? NOT_STATED,
    page: row[`${field}__page`] ?? null,
  };
  return s.inOneTransaction(() => {
    const id = Number(
      s.db
        .prepare(
          "INSERT INTO corrections (schema, row_key, field, kind, cell, was, who, why, at, request) VALUES (?, ?, ?, 'settle', ?, ?, ?, ?, ?, ?)",
        )
        .run(
          schema.name,
          key,
          field,
          JSON.stringify({ ...chosen.cell, file: chosen.file, source: chosen.source, over }),
          JSON.stringify(showing),
          (by.who ?? "").trim() || "a person",
          (by.why ?? "").trim() || null,
          new Date().toISOString(),
          (by.request ?? "").trim() || null,
        ).lastInsertRowid,
    );
    projection(s, schema, -1, []).key(key);
    return id;
  });
}

function fix(
  s: Store,
  kind: "correct" | "confirm",
  schema: Schema,
  rowKey: string,
  field: string,
  given: { value: unknown; unit?: string | null; basis?: string | null } | null,
  by: By,
): number {
  s.ensureTable(schema);
  const key = rowKey.trim().toLowerCase();
  const f = schema.fields.find((x) => x.name === field);
  if (!f) throw new Error(`"${field}" is no field of ${schema.name}.`);
  if (schema.key.includes(field))
    throw new Error(
      `"${field}" is part of the row's key and cannot be corrected: it is what says which row this is. Read a file with the right ${field}, or correct the file.`,
    );
  const row = s.db.prepare(`SELECT * FROM ${q(s.tableOf(schema))} WHERE _key = ?`).get(key) as
    Record<string, unknown> | undefined;
  if (!row) throw new Error(`There is no row "${rowKey}" in ${s.tableOf(schema)}.`);
  const showing: Cell = {
    value: f.type === "boolean" && row[field] != null ? !!row[field] : ((row[field] as Cell["value"]) ?? null),
    unit: (row[`${field}__unit`] as string | null) ?? null,
    basis: (row[`${field}__basis`] as string | null) ?? null,
    raw: String(row[`${field}__raw`] ?? NOT_STATED),
    page: (row[`${field}__page`] as number | null) ?? null,
  };
  let cell = showing;
  if (kind === "confirm") {
    if (showing.value == null)
      throw new Error(`${field} of "${rowKey}" shows no value, so there is nothing to confirm. Correct it instead.`);
  } else {
    const flags: string[] = [];
    const said = given!.value === null ? "none" : String(given!.value);
    // A correction to "no value" is allowed: it says the file was wrong to state one. Its raw is the person's own words.
    cell =
      given!.value === null
        ? { value: null, unit: null, basis: null, raw: "Corrected to no value", page: null }
        : checkCell(
            f,
            {
              value: given!.value,
              unit: given!.unit ?? showing.unit ?? f.unit ?? (f.units?.length === 1 ? f.units[0] : null),
              basis: given!.basis ?? showing.basis ?? null,
              raw: said,
              page: null,
            },
            null,
            "the correction",
            flags,
          );
    if (flags.length || (given!.value !== null && cell.value == null))
      throw new Error(
        `That correction cannot be used: ${(flags[0] ?? `${said} is not a value this field takes`).replace(/^the correction: /, "").replace(/; stored as none with its raw .*$/, "")}.`,
      );
    cell = { ...cell, page: null };
  }
  return s.inOneTransaction(() => {
    const id = Number(
      s.db
        .prepare(
          "INSERT INTO corrections (schema, row_key, field, kind, cell, was, who, why, at, request) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          schema.name,
          key,
          field,
          kind,
          JSON.stringify(cell),
          JSON.stringify(showing),
          (by.who ?? "").trim() || "a person",
          (by.why ?? "").trim() || null,
          new Date().toISOString(),
          (by.request ?? "").trim() || null,
        ).lastInsertRowid,
    );
    projection(s, schema, -1, []).key(key);
    return id;
  });
}

/**
 * EVERY UNDISPUTED VALUE OF ONE FILE CONFIRMED IN ONE GO. A value is confirmed when it shows from that file, is a typed value
 * (words kept with no value are not), is not already corrected, settled or confirmed, and is not part of a disagreement
 * nobody has settled. Everything else is left for a person to look at one by one, and counted. The key's own fields are not
 * confirmed: they are what says which row it is.
 */
export function confirmFile(
  s: Store,
  schema: Schema,
  fileName: string,
  by: By = {},
): { confirmed: number; left: Array<{ row: string; field: string; why: string }> } {
  if (!s.db.prepare("SELECT 1 FROM documents WHERE name = ?").get(fileName))
    throw new Error(`There is no file named "${fileName}" on file.`);
  const open = new Set(
    s
      .conflicts(schema)
      .filter((c) => !c.settled)
      .map((c) => `${c.rowKey}\u001f${c.field}`),
  );
  const left: Array<{ row: string; field: string; why: string }> = [];
  let confirmed = 0;
  for (const row of s.rows(schema)) {
    if (row._key == null) continue;
    for (const f of schema.fields) {
      if (schema.key.includes(f.name) || row[`${f.name}__file`] !== fileName) continue;
      const where = { row: String(row._key), field: f.name };
      if (row[f.name] == null) {
        if (row[`${f.name}__raw`] !== NOT_STATED)
          left.push({ ...where, why: `the file prints "${row[`${f.name}__raw`]}", which is no typed value` });
        continue;
      }
      if (row[`${f.name}__by`]) continue;
      if (open.has(`${row._key}\u001f${f.name}`)) {
        left.push({ ...where, why: "another reading disagrees and nobody has settled it" });
        continue;
      }
      s.confirm(schema, String(row._key), f.name, by);
      confirmed++;
    }
  }
  return { confirmed, left };
}

/** A NOTE LEFT ON A VALUE, for whoever looks at it next. It changes nothing about the value. */
export function comment(s: Store, schema: Schema, rowKey: string, field: string, said: string, who?: string): number {
  const key = rowKey.trim().toLowerCase(),
    text = said.trim();
  if (!schema.fields.some((x) => x.name === field)) throw new Error(`"${field}" is no field of ${schema.name}.`);
  if (!text) throw new Error("A comment needs some words.");
  if (text.length > COMMENT_MOST)
    throw new Error(`A comment is at most ${COMMENT_MOST} characters; this one is ${text.length}. Shorten it.`);
  s.ensureTable(schema);
  if (!s.db.prepare(`SELECT 1 FROM ${q(s.tableOf(schema))} WHERE _key = ?`).get(key))
    throw new Error(`There is no row "${rowKey}" in ${s.tableOf(schema)}.`);
  return Number(
    s.db
      .prepare("INSERT INTO comments (schema, row_key, field, who, said, at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(schema.name, key, field, (who ?? "").trim() || "a person", text, new Date().toISOString()).lastInsertRowid,
  );
}

/** The comments on a schema's values, oldest first; on one row, or on one field of it, when asked. */
export function comments(
  s: Store,
  schema: Schema,
  rowKey?: string,
  field?: string,
): Array<{ id: number; rowKey: string; field: string; who: string; said: string; at: string }> {
  return (
    s.db
      .prepare(
        "SELECT id, row_key, field, who, said, at FROM comments WHERE schema = ? AND (? IS NULL OR row_key = ?) AND (? IS NULL OR field = ?) ORDER BY id",
      )
      .all(
        schema.name,
        rowKey?.trim().toLowerCase() ?? null,
        rowKey?.trim().toLowerCase() ?? null,
        field ?? null,
        field ?? null,
      ) as Array<{ id: number; row_key: string; field: string; who: string; said: string; at: string }>
  ).map((c) => ({ id: c.id, rowKey: c.row_key, field: c.field, who: c.who, said: c.said, at: c.at }));
}

/** A correction or confirmation taken back. It stays on the record, marked as undone; the row goes back to what the files say. */
export function undoCorrection(s: Store, schema: Schema, id: number, by: By = {}): void {
  const c = s.db
    .prepare("SELECT row_key, undone_at FROM corrections WHERE id = ? AND schema = ?")
    .get(id, schema.name) as { row_key: string; undone_at: string | null } | undefined;
  if (!c) throw new Error(`There is no correction ${id} for ${schema.name}.`);
  if (c.undone_at) throw new Error(`Correction ${id} was already undone.`);
  s.inOneTransaction(() => {
    // Taking a correction back is itself a change by a person: when, who, and the request that asked are kept on it.
    s.db
      .prepare("UPDATE corrections SET undone_at = ?, undone_by = ?, undone_request = ? WHERE id = ?")
      .run(new Date().toISOString(), (by.who ?? "").trim() || "a person", (by.request ?? "").trim() || null, id);
    projection(s, schema, -1, []).key(c.row_key);
  });
}

/** Every correction and confirmation of a schema's rows, newest first, the undone ones too. */
export function corrections(
  s: Store,
  schema: Schema,
): Array<{
  id: number;
  rowKey: string;
  field: string;
  kind: "correct" | "confirm" | "settle";
  value: Cell["value"];
  unit: string | null;
  /** For a choice between files: the file whose value was chosen. */ file: string | null;
  was: Cell;
  who: string;
  why: string | null;
  at: string;
  /** The request that asked for it; none on a change made before requests were recorded, or by a caller that named none. */
  request: string | null;
  undoneAt: string | null;
  /** Who took it back; none while it stands, and none on one taken back before this was recorded. */
  undoneBy: string | null;
}> {
  return (
    s.db.prepare("SELECT * FROM corrections WHERE schema = ? ORDER BY id DESC").all(schema.name) as Array<
      Record<string, unknown>
    >
  ).map((r) => {
    const cell = JSON.parse(String(r.cell)) as Cell & { file?: string };
    return {
      id: Number(r.id),
      rowKey: String(r.row_key),
      field: String(r.field),
      kind: r.kind as "correct" | "confirm" | "settle",
      value: cell.value,
      unit: cell.unit,
      file: cell.file ?? null,
      was: JSON.parse(String(r.was)) as Cell,
      who: String(r.who),
      why: (r.why as string | null) ?? null,
      at: String(r.at),
      request: (r.request as string | null) ?? null,
      undoneAt: (r.undone_at as string | null) ?? null,
      undoneBy: (r.undone_by as string | null) ?? null,
    };
  });
}
