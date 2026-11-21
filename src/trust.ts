/**
 * WHICH READING OF A ROW SHOWS, WHEN TWO FILES READ THE SAME ROW. The order: the newer day wins; on the same day the more
 * trusted kind of source wins (the schema's own list, most trusted first; a kind not on the list ranks last); with those
 * equal, the file read later. Every reading is kept; where two disagree on a typed value the disagreement is recorded with
 * which one shows and why. Values are compared as typed values, never as words. Pure.
 */
import type { Cell } from "./handback";
import type { Schema } from "./schema";

export type Candidate = { readingId: number; docId: number; observedOn: string; sourceKind: string | null };

const rankOf = (schema: Schema, kind: string | null): number => {
  const i = kind ? (schema.sources ?? []).indexOf(kind) : -1;
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
};

/** Negative when `a` shows over `b`. */
export function compareTrust(schema: Schema, a: Candidate, b: Candidate): number {
  if (a.observedOn !== b.observedOn) return a.observedOn > b.observedOn ? -1 : 1;
  const ra = rankOf(schema, a.sourceKind),
    rb = rankOf(schema, b.sourceKind);
  if (ra !== rb) return ra - rb;
  return b.readingId - a.readingId;
}

/** Why the winner shows over the other, in plain words. */
export function whyShown(schema: Schema, winner: Candidate, other: Candidate): string {
  if (winner.observedOn !== other.observedOn)
    return `the newer file shows (${winner.observedOn} over ${other.observedOn})`;
  if (rankOf(schema, winner.sourceKind) !== rankOf(schema, other.sourceKind))
    return `both are of ${winner.observedOn}; the more trusted kind of source shows (${winner.sourceKind ?? "none given"} over ${other.sourceKind ?? "none given"})`;
  return `both are of ${winner.observedOn} and of the same trust; the file read later shows; check which is right`;
}

/** The fields two readings state differently: both state a value, and the value or its unit differs. */
export function differingFields(schema: Schema, a: Record<string, Cell>, b: Record<string, Cell>): string[] {
  return schema.fields
    .map((f) => f.name)
    .filter((n) => {
      const x = a[n],
        y = b[n];
      return x?.value != null && y?.value != null && (x.value !== y.value || (x.unit ?? null) !== (y.unit ?? null));
    });
}
