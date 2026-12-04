/**
 * THE PARSERS KEPT FOR LAYOUTS, FOR A PERSON TO READ AND SIGN OFF. Each is a program the model wrote. It runs in the vendor's
 * sandbox, never on this machine, so an approval is a record and not a lock: a parser that is not approved is still used.
 * The approved words are kept, so that a later fix by the model can be set against them.
 *
 * Part of the store: these run SQL through the store's own connection and are reached only through the Store class.
 */
import type { KeptParser, Store } from "../store";
import type { By } from "./shared";

/** Every parser kept, the newest used first; the ones set aside too. */
export function listParsers(s: Store): KeptParser[] {
  return (
    s.db
      .prepare(
        `SELECT p.id, (SELECT name FROM schemas_seen WHERE hash = p.schema_hash ORDER BY first_seen LIMIT 1) AS schema,
          p.program, p.uses, p.created_at, p.last_used_at, p.fixed_at, p.set_aside_at, p.approved_by, p.approved_at, p.approved_program,
          (SELECT d.name FROM runs r JOIN documents d ON d.id = r.doc_id WHERE r.fingerprint = p.fingerprint AND r.schema_hash = p.schema_hash AND d.forgotten_at IS NULL ORDER BY r.id DESC LIMIT 1) AS file
        FROM parsers p ORDER BY p.last_used_at DESC, p.id DESC`,
      )
      .all() as Array<Record<string, string | number | null>>
  ).map((r) => ({
    id: Number(r.id),
    schema: r.schema as string | null,
    file: r.file as string | null,
    program: String(r.program),
    uses: Number(r.uses),
    createdAt: String(r.created_at),
    lastUsedAt: r.last_used_at as string | null,
    fixedAt: r.fixed_at as string | null,
    setAsideAt: r.set_aside_at as string | null,
    approved:
      r.approved_at == null
        ? null
        : {
            by: String(r.approved_by),
            at: String(r.approved_at),
            program: String(r.approved_program),
            changedSince: r.approved_program !== r.program,
          },
  }));
}

function one(s: Store, id: number): KeptParser {
  const p = listParsers(s).find((x) => x.id === id);
  if (!p) throw new Error(`There is no kept parser ${id}. "reader parsers list" gives their numbers.`);
  return p;
}

/** Signed off as it is now, by someone. Said again after a fix, it covers the fixed words. */
export function approveParser(s: Store, id: number, by: By = {}): KeptParser {
  const p = one(s, id);
  s.db
    .prepare("UPDATE parsers SET approved_by = ?, approved_at = ?, approved_program = ? WHERE id = ?")
    .run((by.who ?? "").trim() || "a person", new Date().toISOString(), p.program, id);
  return one(s, id);
}

/** Set aside: not used again, and still on file. `back` uses it again. */
export function setParserAside(s: Store, id: number, back = false): KeptParser {
  one(s, id);
  s.db.prepare("UPDATE parsers SET set_aside_at = ? WHERE id = ?").run(back ? null : new Date().toISOString(), id);
  return one(s, id);
}
