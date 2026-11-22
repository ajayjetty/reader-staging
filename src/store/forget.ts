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

/**
 * A DOCUMENT FORGOTTEN: the file's own bytes, its pages and words, every reading taken from it, its runs and anything held
 * from it are deleted, and every row it fed is put together again from the files that are left (a row no other file states
 * is gone). A person's corrections of those rows are kept: they are the person's, not the file's. One transaction: all of it
 * or none. Returns what was deleted. This cannot be undone; the file would have to be read again.
 */
export function forget(
  s: Store,
  fileName: string,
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
    s.db.prepare("DELETE FROM documents WHERE id = ?").run(doc.id);
    return { file: fileName, readings, rowsGone, schemas: names };
  });
  // The bytes go last, once the record of them is gone; if this fails the file is an orphan on disk, never a ghost in the data.
  rmSync(join(s.dir, "files", doc.stored_as), { force: true });
  return out;
}
