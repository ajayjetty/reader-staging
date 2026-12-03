/**
 * THE CONTRACT CHECK: the terms read from contracts, set against what the user treats as usual, with every difference
 * listed beside the words as printed and the page.
 *
 * "Usual" is either written down by the user (a limit per field: least, most, is, one of, stated) or, where nothing is
 * written for a field, learned from the other contracts on file: a value that differs from what most of them say. The
 * model reads the contract and types each value; this code only compares typed values. It never reads a clause's words.
 */
import { z } from "zod";
import type { Cell } from "./handback";
import type { Schema } from "./schema";

const RULE = z
  .object({
    least: z.number().optional(),
    most: z.number().optional(),
    is: z.union([z.boolean(), z.string(), z.number()]).optional(),
    oneOf: z
      .array(z.union([z.string(), z.number()]))
      .min(1)
      .optional(),
    stated: z.literal(true).optional(),
  })
  .strict();
const USUAL = z.object({ about: z.string().optional(), fields: z.record(z.string(), RULE) }).strict();
export type Usual = z.infer<typeof USUAL>;

/** The user's file of what is usual, checked against the schema: a rule for a field the schema has not is refused. Pure. */
export function parseUsual(json: unknown, schema: Schema): Usual {
  const u = USUAL.parse(json);
  for (const name of Object.keys(u.fields))
    if (!schema.fields.some((f) => f.name === name))
      throw new Error(`The usual terms name "${name}", which is no field of ${schema.name}.`);
  return u;
}

export type Finding = {
  contract: string;
  field: string;
  value: Cell["value"];
  unit: string | null;
  raw: string;
  page: number | null;
  file: string | null;
  usual: string;
  /** Where the usual comes from: the user's own rule, or the other contracts. */ from:
    "your rule" | "the other contracts";
};

const same = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" ? a.trim().toLowerCase() === b.trim().toLowerCase() : a === b;

/** One value against one rule: what the usual is, said, when the value is not it; null when it is. Pure. */
function differs(value: Cell["value"], r: z.infer<typeof RULE>): string | null {
  if (value == null) return r.stated ? "stated" : null;
  if (r.is !== undefined && !same(value, r.is)) return `${String(r.is)}`;
  if (r.oneOf && !r.oneOf.some((x) => same(value, x))) return `one of ${r.oneOf.join(", ")}`;
  if (typeof value === "number") {
    if (r.least != null && value < r.least) return `at least ${r.least}`;
    if (r.most != null && value > r.most) return `at most ${r.most}`;
  }
  return null;
}

/**
 * EVERY TERM THAT DIFFERS FROM THE USUAL. A field with a rule of the user's is checked against it. A field with none is
 * checked against the other contracts when at least `learnFrom` of them state it and more than half agree on one value. A
 * value not stated is a finding only where the user asked for it to be stated. Pure.
 */
export function checkContracts(
  schema: Schema,
  rows: Array<{ key: string; file: string | null; cells: Record<string, Cell & { file?: string }> }>,
  usual: Usual,
  learnFrom = 3,
): Finding[] {
  const out: Finding[] = [];
  for (const f of schema.fields) {
    if (schema.key.includes(f.name)) continue;
    const rule = usual.fields[f.name];
    for (const r of rows) {
      const c = r.cells[f.name];
      if (!c) continue;
      let said: string | null = null,
        from: Finding["from"] = "your rule";
      if (rule) said = differs(c.value, rule);
      else if (c.value != null) {
        const others = rows.filter((x) => x !== r && x.cells[f.name]?.value != null).map((x) => x.cells[f.name].value);
        if (others.length >= learnFrom) {
          const counts = new Map<string, { v: Cell["value"]; n: number }>();
          for (const v of others) {
            const k = typeof v === "string" ? v.trim().toLowerCase() : JSON.stringify(v);
            counts.set(k, { v, n: (counts.get(k)?.n ?? 0) + 1 });
          }
          const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
          if (top.n > others.length / 2 && !same(c.value, top.v)) {
            said = `${String(top.v)}, as ${top.n} of the other ${others.length} contracts say`;
            from = "the other contracts";
          }
        }
      }
      if (said)
        out.push({
          contract: r.key,
          field: f.name,
          value: c.value,
          unit: c.unit,
          raw: c.raw,
          page: c.page,
          file: c.file ?? r.file,
          usual: said,
          from,
        });
    }
  }
  return out.sort((a, b) => (a.contract < b.contract ? -1 : a.contract > b.contract ? 1 : 0));
}
