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
 * does not counts each of its values as invented. Units are counted apart (UnitScore) and never change these. Extras are not scored. Rows are paired by the schema's key, the first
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
  /** The unit the file prints for a field; null when it prints none. A field not named here has no unit checked. */
  units?: Record<string, string | null>;
};
/** Units checked against what the file prints, for every row read: a unit nobody printed is the worst kind here too. */
export type UnitScore = {
  right: number;
  wrong: number;
  invented: number;
  misses: Array<{
    row: string;
    field: string;
    outcome: "wrong" | "invented";
    expected: string | null;
    got: string | null;
  }>;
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
  /** Rows matched to the key by everything but one key field, which is then counted wrong. */ rowsPaired: string[];
  /** Only when the key states units. */ units?: UnitScore;
  /** The same read counted with rows matched by their whole key only, as the scorer first did. */
  strict: { right: number; keptRaw: number; wrong: number; missed: number; invented: number };
};

const same = (a: KeyValue, b: unknown): boolean => {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
  if (typeof a === "string" && typeof b === "string")
    return a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
  return a === b;
};
const printed = (k: KeyValue): k is { printed: string } => k !== null && typeof k === "object";

/**
 * ROWS MATCHED BY EVERYTHING BUT ONE KEY FIELD. One key field read a little differently is one wrong value; counting the row
 * as missed and as invented counts it twenty times. A row is matched so only when exactly one key field differs, at least
 * two and three quarters of its other stated values agree, and neither row could be matched with any other. Pure.
 */
function nearPairs(
  schema: Schema,
  wants: Array<Record<string, KeyValue>>,
  got: Row[],
): Map<Record<string, KeyValue>, Row> {
  const fits = (w: Record<string, KeyValue>, r: Row) => {
    const differ = schema.key.filter((k) => printed(w[k] ?? null) || !same(w[k] ?? null, r.cells[k]?.value ?? null));
    if (differ.length !== 1 || w[differ[0]] == null || r.cells[differ[0]]?.value == null) return false;
    const rest = schema.fields.filter((f) => !schema.key.some((k) => k === f.name) && w[f.name] != null);
    const agree = rest.filter((f) => {
      const x = w[f.name],
        c = r.cells[f.name];
      return printed(x) ? c?.value == null && same(x.printed, c?.raw) : same(x, c?.value ?? null);
    }).length;
    return agree >= 2 && agree >= rest.length * 0.75;
  };
  const out = new Map<Record<string, KeyValue>, Row>();
  for (const w of wants) {
    const c = got.filter((r) => fits(w, r));
    if (c.length === 1 && wants.filter((x) => fits(x, c[0])).length === 1) out.set(w, c[0]);
  }
  return out;
}

export function score(schema: Schema, key: AnswerKey, rows: Row[]): Score {
  const { right, keptRaw, wrong, missed, invented } = count(schema, key, rows, false);
  return { ...count(schema, key, rows, true), strict: { right, keptRaw, wrong, missed, invented } };
}

function count(schema: Schema, key: AnswerKey, rows: Row[], near: boolean): Omit<Score, "strict"> {
  const out: Omit<Score, "strict"> = {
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
    rowsPaired: [],
  };
  const keyOfKeyRow = (r: Record<string, KeyValue>) =>
    schema.key.map((k) => (r[k] == null || printed(r[k]) ? "" : String(r[k]).trim().toLowerCase())).join("\u001f");
  const read = new Map<string, Row[]>();
  for (const r of rows) {
    const k = keyOf(schema, r) ?? "";
    read.set(k, [...(read.get(k) ?? []), r]);
  }
  const name = (k: string) => k.split("\u001f").join(" + ") || "(no key)";
  const exact = new Map(key.rows.map((w) => [w, read.get(keyOfKeyRow(w))?.shift()] as const));
  const pairs = near
    ? nearPairs(
        schema,
        key.rows.filter((w) => !exact.get(w)),
        [...read.values()].flat(),
      )
    : new Map<Record<string, KeyValue>, Row>();
  for (const [k, left] of read)
    read.set(
      k,
      left.filter((r) => ![...pairs.values()].some((p) => p === r)),
    );
  const units: UnitScore = { right: 0, wrong: 0, invented: 0, misses: [] };
  for (const want of key.rows) {
    const k = keyOfKeyRow(want);
    const got = exact.get(want) ?? pairs.get(want);
    if (!exact.get(want) && got) out.rowsPaired.push(name(k));
    if (!got) out.rowsMissing.push(name(k));
    for (const f of schema.fields) {
      const expected = want[f.name] ?? null;
      const cell = got?.cells[f.name];
      const value = cell?.value ?? null,
        raw = cell?.raw ?? null;
      const unit = key.units?.[f.name];
      if (cell && unit !== undefined && (value != null || unit === null)) {
        const got = cell.unit ?? null;
        if (got === unit) units.right++;
        else {
          const outcome = unit === null ? "invented" : "wrong";
          units[outcome]++;
          units.misses.push({ row: name(k), field: f.name, outcome, expected: unit, got });
        }
      }
      const note = (outcome: Miss["outcome"]) => {
        out[outcome]++;
        out.misses.push({ row: name(k), field: f.name, outcome, expected, got: value, raw });
      };
      if (printed(expected)) {
        if (value != null) note("invented");
        else if (raw != null && same(expected.printed, raw)) out.keptRaw++;
        else note("missed");
      } else if (expected === null) {
        // A row that was not read says nothing about a field the file leaves unstated: no credit.
        if (!got) continue;
        if (value != null) note("invented");
        // Words kept where the file prints none. A dash, or any mark with no letter and no digit, is a blank in print.
        else if (raw !== NOT_STATED && raw != null && /[\p{L}\p{N}]/u.test(raw)) note("wrong");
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
  if (key.units) out.units = units;
  return out;
}

/** The score in a few plain lines. */
export function scoreSaid(s: Score): string[] {
  const total = s.right + s.keptRaw + s.wrong + s.missed + s.invented;
  return [
    `${total} values checked in ${s.rowsInKey} rows of the key (${s.rowsRead} rows read).`,
    `right ${s.right}, kept raw ${s.keptRaw}, wrong ${s.wrong}, missed ${s.missed}, invented ${s.invented}.`,
    ...(s.units ? [`Units: right ${s.units.right}, wrong ${s.units.wrong}, invented ${s.units.invented}.`] : []),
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
