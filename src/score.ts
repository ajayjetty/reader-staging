/**
 * THE SCORE OF A READ AGAINST AN ANSWER KEY. Every field of every row lands in exactly one of these:
 *
 *   right        the key states a value and the read has it (a number to six decimal places; words without regard to case
 *                or runs of spaces), or the key says not stated and the read says not stated
 *   kept raw     the file prints words where a typed value goes ("Call for quote"); the read stored no value and kept
 *                those words. This is a right answer, counted apart
 *   wrong        the key states a value and the read has a different one
 *   missed       the key states a value and the read has none
 *   invented     the key says the file does not state it, and the read has a value. The worst kind: a number nobody printed
 *
 * A row in the key that the read does not have counts each of its stated values as missed; a row the read has that the key
 * does not counts each of its values as invented. Extras are not scored. Rows are paired by the schema's key, the first
 * printing with the first, the second with the second. Pure.
 */
import { keyOf, NOT_STATED, type Row } from "./handback";
import type { Schema } from "./schema";

/** One field in an answer key: its value as stored (in the schema's unit); null for not stated; {printed} for words kept with no value. */
export type KeyValue = string | number | boolean | null | { printed: string };
export type AnswerKey = {
  schema: string;
  file: string;
  /** The file should be refused, not read. */ refused?: boolean;
  rows: Array<Record<string, KeyValue>>;
};
export type Outcome = "right" | "kept raw" | "wrong" | "missed" | "invented";
export type Miss = {
  row: string;
  field: string;
  outcome: Exclude<Outcome, "right" | "kept raw">;
  expected: KeyValue;
  got: unknown;
  raw: string | null;
};
export type Score = {
  right: number;
  keptRaw: number;
  wrong: number;
  missed: number;
  invented: number;
  rowsInKey: number;
  rowsRead: number;
  rowsMissing: string[];
  rowsExtra: string[];
  misses: Miss[];
};

const same = (a: KeyValue, b: unknown): boolean => {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
  if (typeof a === "string" && typeof b === "string")
    return a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
  return a === b;
};
const printed = (k: KeyValue): k is { printed: string } => k !== null && typeof k === "object";

export function score(schema: Schema, key: AnswerKey, rows: Row[]): Score {
  const out: Score = {
    right: 0,
    keptRaw: 0,
    wrong: 0,
    missed: 0,
    invented: 0,
    rowsInKey: key.rows.length,
    rowsRead: rows.length,
    rowsMissing: [],
    rowsExtra: [],
    misses: [],
  };
  const keyOfKeyRow = (r: Record<string, KeyValue>) =>
    schema.key.map((k) => (r[k] == null || printed(r[k]) ? "" : String(r[k]).trim().toLowerCase())).join("\u001f");
  const read = new Map<string, Row[]>();
  for (const r of rows) {
    const k = keyOf(schema, r) ?? "";
    read.set(k, [...(read.get(k) ?? []), r]);
  }
  const name = (k: string) => k.split("\u001f").join(" + ") || "(no key)";
  for (const want of key.rows) {
    const k = keyOfKeyRow(want);
    const got = read.get(k)?.shift();
    if (!got) out.rowsMissing.push(name(k));
    for (const f of schema.fields) {
      const expected = want[f.name] ?? null;
      const cell = got?.cells[f.name];
      const value = cell?.value ?? null,
        raw = cell?.raw ?? null;
      const note = (outcome: Miss["outcome"]) => {
        out[outcome]++;
        out.misses.push({ row: name(k), field: f.name, outcome, expected, got: value, raw });
      };
      if (printed(expected)) {
        if (value != null) note("invented");
        else if (raw != null && same(expected.printed, raw)) out.keptRaw++;
        else note("missed");
      } else if (expected === null) {
        if (value != null) note("invented");
        else if (got && raw !== NOT_STATED)
          note("wrong"); // words kept where the file prints none
        else out.right++;
      } else if (value == null) note("missed");
      else if (same(expected, value)) out.right++;
      else note("wrong");
    }
  }
  for (const [k, left] of read)
    for (const extra of left) {
      out.rowsExtra.push(name(k));
      for (const f of schema.fields)
        if (extra.cells[f.name]?.value != null) {
          out.invented++;
          out.misses.push({
            row: name(k),
            field: f.name,
            outcome: "invented",
            expected: null,
            got: extra.cells[f.name].value,
            raw: extra.cells[f.name].raw,
          });
        }
    }
  return out;
}

/** The score in a few plain lines. */
export function scoreSaid(s: Score): string[] {
  const total = s.right + s.keptRaw + s.wrong + s.missed + s.invented;
  return [
    `${total} values checked in ${s.rowsInKey} rows of the key (${s.rowsRead} rows read).`,
    `right ${s.right}, kept raw ${s.keptRaw}, wrong ${s.wrong}, missed ${s.missed}, invented ${s.invented}.`,
    ...(s.rowsMissing.length ? [`Rows in the key that were not read: ${s.rowsMissing.join(", ")}.`] : []),
    ...(s.rowsExtra.length ? [`Rows read that are not in the key: ${s.rowsExtra.join(", ")}.`] : []),
    ...s.misses
      .slice(0, 40)
      .map(
        (m) =>
          `  ${m.outcome}: ${m.row} ${m.field}: the key says ${m.expected === null ? "not stated" : typeof m.expected === "object" ? `printed "${m.expected.printed}", no value` : JSON.stringify(m.expected)}; read ${m.got == null ? `no value${m.raw && m.raw !== NOT_STATED ? ` (kept "${m.raw}")` : ""}` : JSON.stringify(m.got)}`,
      ),
    ...(s.misses.length > 40 ? [`  and ${s.misses.length - 40} more.`] : []),
  ];
}
