/**
 * FORGETTING A FILE: the one place a user's readings are deleted, because the user asked for it by the file's name.
 * Everything read from the file goes, the rows it fed are put together again from what is left, and its bytes go last.
 *
 * Part of the store: these run SQL through the store's own connection and are reached only through the Store class.
 */
import { rmSync } from "node:fs";
import { join } from "node:path";
import { type Schema } from "../schema";
import type { Store } from "../store";
import { q } from "./shared";
import { projection } from "./save";

type By = { who?: string; request?: string };
/**
 * THE RECORD OF WHO SET ASIDE, BROUGHT BACK OR ERASED A FILE. It holds the file's number and no name: an erased file leaves
 * no words behind, and the record that it was erased still stands.
 */
function logFile(s: Store, action: "forget" | "unforget" | "erase", docId: number, readings: number, by: By): void {
  s.db
    .prepare("INSERT INTO file_log (action, doc_id, readings, who, request, at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(action, docId, readings, (by.who ?? "").trim() || "a person", by.request ?? null, new Date().toISOString());
}

/** The schemas a file was read against, as last seen: needed to put their rows together again. */
function schemasOf(s: Store, names: string[]): Schema[] {
  return names.map((n) => {
    const b = s.db.prepare("SELECT body FROM schemas_seen WHERE name = ? ORDER BY first_seen DESC LIMIT 1").get(n) as
      { body: string } | undefined;
    if (!b)
      throw new Error(
        `The schema "${n}" this file was read against is not on file, so its rows cannot be put together.`,
      );
    return JSON.parse(b.body) as Schema;
  });
}

/**
 * A DOCUMENT FORGOTTEN IS MARKED, NOT DELETED: it leaves the list of files, its readings stop counting, and the rows it fed
 * are put together again from what is left. Nothing is removed, so `unforget` brings all of it back. To remove the file and
 * every trace for good, a person says so with `erase`.
 */
export function mark(
  s: Store,
  fileName: string,
  by: By = {},
): { file: string; readings: number; rowsGone: number; schemas: string[] } {
  const doc = s.db.prepare("SELECT id FROM documents WHERE name = ? AND forgotten_at IS NULL").get(fileName) as
    { id: number } | undefined;
  if (!doc) throw new Error(`There is no file named "${fileName}" on file.`);
  const touched = s.db
    .prepare("SELECT schema, row_key FROM readings WHERE doc_id = ? AND forgotten_at IS NULL")
    .all(doc.id) as Array<{ schema: string; row_key: string | null }>;
  const names = Array.from(new Set(touched.map((t) => t.schema)));
  const schemas = schemasOf(s, names);
  return s.inOneTransaction(() => {
    const at = new Date().toISOString();
    s.db.prepare("UPDATE documents SET forgotten_at = ? WHERE id = ?").run(at, doc.id);
    const readings = Number(
      s.db.prepare("UPDATE readings SET forgotten_at = ? WHERE doc_id = ? AND forgotten_at IS NULL").run(at, doc.id)
        .changes,
    );
    let rowsGone = 0;
    for (const schema of schemas) {
      s.ensureTable(schema);
      const t = q(s.tableOf(schema));
      const count = () => Number((s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
      const before = count();
      s.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ? AND _key IS NULL`).run(doc.id);
      const project = projection(s, schema, -1, []);
      for (const key of new Set(
        touched.filter((x) => x.schema === schema.name && x.row_key != null).map((x) => x.row_key as string),
      ))
        project.key(key);
      rowsGone += before - count();
    }
    logFile(s, "forget", doc.id, readings, by);
    return { file: fileName, readings, rowsGone, schemas: names };
  });
}

/** A forgotten file brought back: the readings that one act of forgetting marked count again, and the rows are rebuilt. */
export function unforget(
  s: Store,
  fileName: string,
  by: By = {},
): { file: string; readings: number; schemas: string[] } {
  const doc = s.db.prepare("SELECT id, forgotten_at FROM documents WHERE name = ?").get(fileName) as
    { id: number; forgotten_at: string | null } | undefined;
  if (!doc?.forgotten_at)
    throw new Error(`"${fileName}" is not a forgotten file. One that was erased cannot be brought back.`);
  const back = s.db
    .prepare("SELECT id, schema, row_key, superseded_at FROM readings WHERE doc_id = ? AND forgotten_at = ?")
    .all(doc.id, doc.forgotten_at) as Array<{
    id: number;
    schema: string;
    row_key: string | null;
    superseded_at: string | null;
  }>;
  const names = Array.from(new Set(back.map((t) => t.schema)));
  const schemas = schemasOf(s, names);
  return s.inOneTransaction(() => {
    s.db
      .prepare("UPDATE readings SET forgotten_at = NULL WHERE doc_id = ? AND forgotten_at = ?")
      .run(doc.id, doc.forgotten_at);
    s.db.prepare("UPDATE documents SET forgotten_at = NULL WHERE id = ?").run(doc.id);
    for (const schema of schemas) {
      s.ensureTable(schema);
      const project = projection(s, schema, -1, []);
      const mine = back.filter((x) => x.schema === schema.name && !x.superseded_at);
      for (const key of new Set(mine.filter((x) => x.row_key != null).map((x) => x.row_key as string)))
        project.key(key);
      for (const x of mine) if (x.row_key == null) project.loose(x.id);
    }
    logFile(s, "unforget", doc.id, back.length, by);
    return { file: fileName, readings: back.length, schemas: names };
  });
}

/**
 * A DOCUMENT ERASED, on a person's explicit word (`--erase`), which privacy needs: the file's own bytes, its pages and words, every reading taken from it, its runs and anything held
 * from it are deleted, and every row it fed is put together again from the files that are left (a row no other file states
 * is gone). A person's corrections of those rows are kept: they are the person's, not the file's. One transaction: all of it
 * or none. Returns what was deleted. This cannot be undone; the file would have to be read again.
 */
export function erase(
  s: Store,
  fileName: string,
  by: By = {},
): { file: string; readings: number; rowsGone: number; schemas: string[] } {
  const doc = s.db.prepare("SELECT id, stored_as FROM documents WHERE name = ?").get(fileName) as
    { id: number; stored_as: string } | undefined;
  if (!doc) throw new Error(`There is no file named "${fileName}" on file.`);
  const touched = s.db.prepare("SELECT schema, row_key FROM readings WHERE doc_id = ?").all(doc.id) as Array<{
    schema: string;
    row_key: string | null;
  }>;
  const names = Array.from(new Set(touched.map((t) => t.schema)));
  // Each schema as it was last read against: needed to put its rows together again.
  const schemas = names.map((n) => {
    const b = s.db.prepare("SELECT body FROM schemas_seen WHERE name = ? ORDER BY first_seen DESC LIMIT 1").get(n) as
      { body: string } | undefined;
    if (!b)
      throw new Error(
        `The schema "${n}" this file was read against is not on file, so its rows cannot be put together again. Read any file against that schema once, then forget this one.`,
      );
    return JSON.parse(b.body) as Schema;
  });
  const out = s.inOneTransaction(() => {
    let rowsGone = 0;
    s.db
      .prepare("DELETE FROM reading_values WHERE reading_id IN (SELECT id FROM readings WHERE doc_id = ?)")
      .run(doc.id);
    const readings = Number(s.db.prepare("DELETE FROM readings WHERE doc_id = ?").run(doc.id).changes);
    for (const schema of schemas) {
      s.ensureTable(schema);
      const t = q(s.tableOf(schema));
      const before = Number((s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
      s.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ? AND _key IS NULL`).run(doc.id);
      s.db
        .prepare("DELETE FROM conflicts WHERE schema = ? AND doc_id = ? AND kind = 'within_file'")
        .run(schema.name, doc.id);
      const project = projection(s, schema, -1, []);
      for (const key of new Set(
        touched.filter((x) => x.schema === schema.name && x.row_key != null).map((x) => x.row_key as string),
      ))
        project.key(key);
      rowsGone += before - Number((s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
    }
    for (const table of ["pages", "page_runs", "held", "runs"])
      s.db.prepare(`DELETE FROM ${table} WHERE doc_id = ?`).run(doc.id);
    // A choice of this file's value goes with it: marked undone, and the value it copied is wiped, so nothing of it is left.
    s.db
      .prepare(
        "UPDATE corrections SET undone_at = COALESCE(undone_at, ?), undone_by = COALESCE(undone_by, 'the erase of the file chosen'), cell = json_object('value', NULL, 'unit', NULL, 'basis', NULL, 'raw', 'erased', 'page', NULL, 'file', json_extract(cell, '$.file')) WHERE kind = 'settle' AND json_extract(cell, '$.file') = ?",
      )
      .run(new Date().toISOString(), fileName);
    s.db.prepare("DELETE FROM documents WHERE id = ?").run(doc.id);
    logFile(s, "erase", doc.id, readings, by);
    return { file: fileName, readings, rowsGone, schemas: names };
  });
  // The bytes go last, once the record of them is gone; if this fails the file is an orphan on disk, never a ghost in the data.
  rmSync(join(s.dir, "files", doc.stored_as), { force: true });
  return out;
}
