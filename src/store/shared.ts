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
 * Who is making a change, and why. `request` names the one request that asked for it (a command run, a call from the web
 * screen), so that changes made together can be found together. `who` is the name the person gave: Reader has no accounts,
 * so it is their word and not a checked identity.
 */
export type By = { who?: string; why?: string; request?: string };
