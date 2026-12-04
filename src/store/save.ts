/**
 * SAVING A DOCUMENT'S ROWS, AND PUTTING TOGETHER THE ROWS THAT SHOW. One transaction per document. The readings are the
 * record; the rows table is built from them here, field by field, by the trust order, with every disagreement recorded.
 *
 * Part of the store: these run SQL through the store's own connection and are reached only through the Store class.
 */
import { keyOf, NOT_STATED, notStated, type Cell, type Row } from "../handback";
import { type Field, type Schema } from "../schema";
import { compareTrust, differingFields, whyShown, type Candidate } from "../trust";
import type { Conflict, Saved, Store } from "../store";
import { CORRECTION_FILE, FILL_READING_VALUES, q, today } from "./shared";

/**
 * ONE DOCUMENT'S ROWS SAVED, in one transaction. A file read again replaces its own earlier readings. The same row twice in
 * the file is kept once (the first printed), each difference recorded. Then, for every row this file touches, the reading
 * that shows is put together across all files, field by field (trust.ts), and written to the schema's table, each difference recorded.
 */
export function saveDocument(
  s: Store,
  a: {
    schema: Schema;
    docId: number;
    runId: number;
    /** Taken one at a time: only the row in hand is held. */ rows: Iterable<Row>;
    fromFallback: boolean[];
    observedOn: string | null;
    sourceKind: string | null;
  },
): Saved {
  const { schema, docId } = a;
  const observedOn = a.observedOn ?? today();
  const t = q(s.tableOf(schema));
  const names = new Map<number, string>();
  const nameOf = s.db.prepare("SELECT name FROM documents WHERE id = ?");
  const fileOf = (id: number): string => {
    let n = names.get(id);
    if (n === undefined) {
      n = String((nameOf.get(id) as { name: string } | undefined)?.name ?? `document ${id}`);
      names.set(id, n);
    }
    return n;
  };
  const side = (file: string, source: string | null, c: Cell) => ({
    file,
    source,
    value: c.value,
    unit: c.unit,
    raw: c.raw,
    page: c.page,
  });
  return s.inOneTransaction(() => {
    s.ensureTable(schema);
    const affected = new Set<string>(
      (
        s.db
          .prepare(
            "SELECT DISTINCT row_key FROM readings WHERE schema = ? AND doc_id = ? AND row_key IS NOT NULL AND superseded_at IS NULL",
          )
          .all(schema.name, docId) as Array<{ row_key: string }>
      ).map((r) => r.row_key),
    );
    // A FILE READ AGAIN DOES NOT WIPE WHAT IT GAVE BEFORE. Its earlier readings are marked as superseded, with when, and
    // stay on file; only the readings not superseded count from here on. (Nothing a read stored is ever deleted by another
    // read. The one thing that deletes readings is a person asking for a file to be forgotten.)
    s.db
      .prepare("UPDATE readings SET superseded_at = ? WHERE schema = ? AND doc_id = ? AND superseded_at IS NULL")
      .run(new Date().toISOString(), schema.name, docId);
    s.db
      .prepare("DELETE FROM conflicts WHERE schema = ? AND doc_id = ? AND kind = 'within_file'")
      .run(schema.name, docId);
    s.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ?`).run(docId);
    const conflicts: Conflict[] = [];
    const putConflict = s.db.prepare(
      "INSERT INTO conflicts (schema, kind, row_key, field, doc_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const note = (c: Conflict) => {
      conflicts.push(c);
      putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c));
    };
    const putReading = s.db.prepare(
      "INSERT INTO readings (schema, row_key, doc_id, run_id, page, stated_source, source_kind, observed_on, from_fallback, dup, cells, extras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const file = fileOf(docId);
    // The keys this file has given. The row itself is on file already, and is looked up only when its key comes again.
    const seen = new Set<string>();
    const firstOf = s.db.prepare(
      "SELECT cells, stated_source FROM readings WHERE schema = ? AND row_key = ? AND run_id = ? AND dup = 0 AND superseded_at IS NULL ORDER BY id LIMIT 1",
    );
    let i = 0;
    const loose: number[] = [];
    let sameRowTwice = 0;
    for (const row of a.rows) {
      const key = keyOf(schema, row);
      const before = key != null && seen.has(key);
      const id = Number(
        putReading.run(
          schema.name,
          key,
          docId,
          a.runId,
          row.page,
          row.statedSource,
          a.sourceKind,
          observedOn,
          Number(!!a.fromFallback[i++]),
          Number(before),
          JSON.stringify(row.cells),
          JSON.stringify(row.extras),
        ).lastInsertRowid,
      );
      if (key == null) {
        loose.push(id);
        continue;
      }
      affected.add(key);
      if (!before) {
        seen.add(key);
        continue;
      }
      const was = firstOf.get(schema.name, key, a.runId) as { cells: string; stated_source: string | null };
      const cells = JSON.parse(was.cells) as Record<string, Cell>;
      const differs = differingFields(schema, cells, row.cells);
      if (!differs.length) {
        sameRowTwice++;
        continue;
      }
      for (const f of differs)
        note({
          kind: "within_file",
          rowKey: key,
          field: f,
          shown: side(file, was.stated_source, cells[f]),
          other: side(file, row.statedSource, row.cells[f]),
          why: "the file prints this row twice with different values; the first printed shows; check which is right",
        });
    }
    s.db.prepare(`${FILL_READING_VALUES} WHERE r.run_id = ? AND r.doc_id = ?`).run(a.runId, docId);
    // The row that shows, for every row this file touches, across all files (projection, below).
    const project = projection(s, schema, docId, conflicts);
    for (const key of affected) project.key(key);
    // A row with no key (a key field not stated) is never merged with another: it is its own row.
    for (const id of loose) project.loose(id);
    const tableRows = Number((s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
    return { stored: seen.size + loose.length, readings: i, unkeyed: loose.length, sameRowTwice, tableRows, conflicts };
  });
}

/**
 * THE ROW THAT SHOWS, FIELD BY FIELD. The readings of a row in trust order (trust.ts); each field is taken from the first
 * reading that states a value for it, so a newer file that leaves a field out does not blank what an older file stated. With
 * no value anywhere, the first reading that printed something there keeps its raw. Each field says which file it is from.
 *
 * A PERSON'S CORRECTION OUTRANKS EVERY FILE. Where someone has corrected a field, the correction shows, whatever any file
 * says, now or later; each file that states something else is recorded as disagreeing with it. Where someone has confirmed
 * a value ("I checked this"), the field says so for as long as that same value shows; if a later file makes another value
 * show, the mark comes off and the change is recorded. A correction never alters a reading: every file's reading is kept.
 */
export function projection(s: Store, schema: Schema, docId: number, conflicts: Conflict[]) {
  const t = q(s.tableOf(schema));
  const names = new Map<number, string>();
  const nameOf = s.db.prepare("SELECT name FROM documents WHERE id = ?");
  const fileOf = (id: number): string => {
    let n = names.get(id);
    if (n === undefined) {
      n = String((nameOf.get(id) as { name: string } | undefined)?.name ?? `document ${id}`);
      names.set(id, n);
    }
    return n;
  };
  const side = (file: string, source: string | null, c: Cell) => ({
    file,
    source,
    value: c.value,
    unit: c.unit,
    raw: c.raw,
    page: c.page,
  });
  const putConflict = s.db.prepare(
    "INSERT INTO conflicts (schema, kind, row_key, field, doc_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
  );
  type R = {
    id: number;
    row_key: string | null;
    doc_id: number;
    page: number | null;
    stated_source: string | null;
    source_kind: string | null;
    observed_on: string;
    from_fallback: number;
    cells: string;
    extras: string;
  };
  const companions = (f: Field) => [
    f.name,
    `${f.name}__unit`,
    `${f.name}__basis`,
    `${f.name}__raw`,
    `${f.name}__page`,
    `${f.name}__cell`,
    `${f.name}__file`,
    `${f.name}__by`,
  ];
  const cols = [
    "_reading_id",
    "_key",
    "_doc_id",
    "_file",
    "_page",
    "_source",
    "_source_kind",
    "_observed_on",
    "_from_fallback",
    "_extras",
    ...schema.fields.flatMap(companions),
  ];
  const putRow = s.db.prepare(
    `INSERT INTO ${t} (${cols.map(q).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
  );
  const cand = (r: R): Candidate => ({
    readingId: r.id,
    docId: r.doc_id,
    observedOn: r.observed_on,
    sourceKind: r.source_kind,
  });
  // A choice between files stands only while the file chosen still counts and still states the value chosen.
  const stillStated = s.db.prepare(
    "SELECT r.cells FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key = ? AND d.name = ? AND r.superseded_at IS NULL AND r.forgotten_at IS NULL",
  );
  const fixesOf = s.db.prepare(
    "SELECT id, field, kind, cell, who, at FROM corrections WHERE schema = ? AND row_key = ? AND undone_at IS NULL ORDER BY id",
  );
  const same = (x: Cell, y: Cell) => x.value === y.value && (x.unit ?? null) === (y.unit ?? null);
  const record = (c: Conflict, mine: boolean) => {
    putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c));
    if (mine) conflicts.push(c);
  };
  const show = (ordered: R[]) => {
    const top = ordered[0];
    const cells = ordered.map((r) => JSON.parse(r.cells) as Record<string, Cell>);
    const extras: Record<string, Cell> = {};
    for (const r of ordered)
      for (const [k, e] of Object.entries(JSON.parse(r.extras) as Record<string, Cell>))
        if (!(k in extras)) extras[k] = e;
    // The newest correction or confirmation of each field that has not been undone.
    const fixes = new Map<string, { kind: string; cell: Cell; who: string; at: string }>();
    if (top.row_key != null)
      for (const f of fixesOf.all(schema.name, top.row_key) as Array<{
        field: string;
        kind: string;
        cell: string;
        who: string;
        at: string;
      }>) {
        const cell = JSON.parse(f.cell) as Cell & { file?: string };
        if (
          f.kind === "settle" &&
          !(stillStated.all(schema.name, top.row_key, cell.file ?? "") as Array<{ cells: string }>).some((r) => {
            const c = (JSON.parse(r.cells) as Record<string, Cell>)[f.field];
            return c != null && same(c, cell);
          })
        )
          continue;
        fixes.set(f.field, { kind: f.kind, cell, who: f.who, at: f.at });
      }
    putRow.run(
      top.id,
      top.row_key,
      top.doc_id,
      fileOf(top.doc_id),
      top.page,
      top.stated_source,
      top.source_kind,
      top.observed_on,
      top.from_fallback,
      JSON.stringify(extras),
      ...schema.fields.flatMap((f) => {
        let at = cells.findIndex((c) => c[f.name]?.value != null);
        if (at < 0) at = cells.findIndex((c) => c[f.name] && c[f.name].raw !== NOT_STATED);
        const read = at < 0 ? notStated() : cells[at][f.name];
        const fix = fixes.get(f.name);
        if (fix?.kind === "correct") {
          const c = fix.cell;
          return [
            typeof c.value === "boolean" ? Number(c.value) : c.value,
            c.unit,
            c.basis,
            c.raw,
            null,
            null,
            CORRECTION_FILE,
            "corrected",
          ];
        }
        // Settled: a person chose one file's value. It shows as that file's value, from that file, marked as their choice.
        if (fix?.kind === "settle") {
          const c = fix.cell as Cell & { file?: string };
          return [
            typeof c.value === "boolean" ? Number(c.value) : c.value,
            c.unit,
            c.basis,
            c.raw,
            c.page,
            c.cell ?? null,
            c.file ?? null,
            "settled",
          ];
        }
        const confirmed = fix?.kind === "confirm" && same(fix.cell, read);
        return [
          typeof read.value === "boolean" ? Number(read.value) : read.value,
          read.unit,
          read.basis,
          read.raw,
          read.page,
          read.cell ?? null,
          at < 0 ? null : fileOf(ordered[at].doc_id),
          confirmed ? "confirmed" : null,
        ];
      }),
    );
    for (const f of schema.fields) {
      const stating = ordered.map((r, i) => ({ r, c: cells[i][f.name] })).filter((x) => x.c?.value != null);
      const fix = fixes.get(f.name);
      const day = fix ? fix.at.slice(0, 10) : "";
      if (fix?.kind === "correct" || fix?.kind === "settle") {
        // Every file that states something other than the person's value disagrees with it; the person's value shows.
        const chosen =
          fix.kind === "settle"
            ? side(
                String((fix.cell as Cell & { file?: string }).file ?? CORRECTION_FILE),
                (fix.cell as Cell & { source?: string | null }).source ?? null,
                fix.cell,
              )
            : side(CORRECTION_FILE, fix.who, fix.cell);
        // A choice between two printings in ONE file is already on record as that file's own disagreement; it is not recorded twice.
        for (const o of stating)
          if (!same(fix.cell, o.c) && !(fix.kind === "settle" && fileOf(o.r.doc_id) === chosen.file))
            record(
              {
                kind: "across_files",
                rowKey: String(top.row_key),
                field: f.name,
                shown: chosen,
                other: side(fileOf(o.r.doc_id), o.r.stated_source, o.c),
                why:
                  fix.kind === "settle"
                    ? `${fix.who} chose this value on ${day}; it shows until that choice is undone`
                    : `${fix.who} corrected this on ${day}; a person's correction shows over every file`,
              },
              o.r.doc_id === docId || docId < 0,
            );
        continue;
      }
      const [w, ...others] = stating;
      // A value someone confirmed, where another value shows now: said, so the confirmation is not silently lost.
      if (fix?.kind === "confirm" && w && !same(fix.cell, w.c))
        record(
          {
            kind: "across_files",
            rowKey: String(top.row_key),
            field: f.name,
            shown: side(fileOf(w.r.doc_id), w.r.stated_source, w.c),
            other: side(CORRECTION_FILE, fix.who, fix.cell),
            why: `${fix.who} confirmed the other value on ${day}; a file read since shows this one; check which is right`,
          },
          w.r.doc_id === docId || docId < 0,
        );
      // Where two readings state a field differently: the one that shows, the other, and why.
      for (const o of others ?? []) {
        if (same(o.c, w.c)) continue;
        record(
          {
            kind: "across_files",
            rowKey: String(top.row_key),
            field: f.name,
            shown: side(fileOf(w.r.doc_id), w.r.stated_source, w.c),
            other: side(fileOf(o.r.doc_id), o.r.stated_source, o.c),
            why: whyShown(schema, cand(w.r), cand(o.r)),
          },
          w.r.doc_id === docId || o.r.doc_id === docId,
        );
      }
    }
  };
  const readingsOf = s.db.prepare(
    "SELECT * FROM readings WHERE schema = ? AND row_key = ? AND dup = 0 AND superseded_at IS NULL AND forgotten_at IS NULL",
  );
  const dropKey = s.db.prepare(`DELETE FROM ${t} WHERE _key = ?`);
  const dropConflicts = s.db.prepare(
    "DELETE FROM conflicts WHERE schema = ? AND row_key = ? AND kind = 'across_files'",
  );
  const one = s.db.prepare("SELECT * FROM readings WHERE id = ?");
  return {
    /** One keyed row put together again from all its readings and its corrections. */
    key: (key: string) => {
      dropKey.run(key);
      dropConflicts.run(schema.name, key);
      const all = readingsOf.all(schema.name, key) as unknown as R[];
      if (!all.length) return;
      all.sort((x, y) => compareTrust(schema, cand(x), cand(y)));
      show(all);
    },
    /** A row with no key is its own row. */
    loose: (id: number) => show([one.get(id) as unknown as R]),
  };
}
