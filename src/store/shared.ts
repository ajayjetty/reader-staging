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
