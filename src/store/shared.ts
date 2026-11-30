/** What every part of the store uses: quoting a name for SQL, a field's column type, today's date, two constants. */
import type { Field } from "../schema";

export const q = (name: string) => `"${name}"`;
/** The longest comment taken. A longer one is refused with its length, never cut. */
export const COMMENT_MOST = 2000;
/** What a value's source says when a person, not a file, gave it. */
export const CORRECTION_FILE = "a person's correction";
export const sqlType = (f: Field) =>
  f.type === "number" ? "REAL" : f.type === "integer" || f.type === "boolean" ? "INTEGER" : "TEXT";
export const today = () => new Date().toISOString().slice(0, 10);
/**
 * THE TYPED COPY OF A READING'S VALUES: one row per field in `reading_values`, the value in the column of its own type, with
 * its unit, basis, printed words, page and cell in columns beside it, so that SQLite holds and can index what was read.
 * Made from the reading by this one statement, on saving and (for a store from an earlier version) on opening.
 */
export const FILL_READING_VALUES = `INSERT OR IGNORE INTO reading_values
  (reading_id, field, value_text, value_number, value_boolean, unit, basis, raw, page, cell)
  SELECT r.id, j.key,
    CASE WHEN json_type(j.value, '$.value') = 'text' THEN json_extract(j.value, '$.value') END,
    CASE WHEN json_type(j.value, '$.value') IN ('integer', 'real') THEN json_extract(j.value, '$.value') END,
    CASE json_type(j.value, '$.value') WHEN 'true' THEN 1 WHEN 'false' THEN 0 END,
    json_extract(j.value, '$.unit'), json_extract(j.value, '$.basis'), json_extract(j.value, '$.raw'),
    json_extract(j.value, '$.page'), json_extract(j.value, '$.cell')
  FROM readings r, json_each(r.cells) j`;

/**
 * Who is making a change, and why. `request` names the one request that asked for it (a command run, a call from the web
 * screen), so that changes made together can be found together. `who` is the name the person gave: Reader has no accounts,
 * so it is their word and not a checked identity.
 */
export type By = { who?: string; why?: string; request?: string };

/** Is this process running on this machine? One that is running but not ours counts as running. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
