import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Model } from "../src/extract";
import { PARSER_FILE, REPORT_FILE, ROWS_FILE } from "../src/handback";
import { parseSchema } from "../src/schema";

export const tmp = () => mkdtempSync(join(tmpdir(), "reader-test-"));
export const FILES = join(import.meta.dirname, "..", "examples", "files");

/** A small schema for the unit tests. */
export const PARTS = parseSchema({
  name: "parts",
  row: "one part",
  key: ["sku"],
  sources: ["sheet", "survey"],
  fields: [
    { name: "sku", type: "text" },
    { name: "price", type: "number", units: ["usd_per_each"] },
    { name: "weight", type: "number", unit: "kg" },
    { name: "qty", type: "integer" },
    { name: "stocked", type: "boolean" },
    { name: "seen", type: "date" },
    { name: "contact", type: "email" },
    { name: "grade", type: "enum", values: ["a", "b"] },
  ],
});

const v = (value: unknown, more: Record<string, unknown> = {}) => ({
  value,
  unit: null,
  basis: null,
  raw: String(value),
  page: 1,
  ...more,
});
export const line = (sku: string, price: number | null, more: Record<string, unknown> = {}) =>
  JSON.stringify({ page: 1, sku: v(sku), price: price == null ? null : v(price, { unit: "usd_per_each" }), ...more });

/** A model played by the test: it hands back exactly these files, and these lines for a page. */
export function fakeModel(a: {
  rows?: string | null;
  report?: unknown;
  program?: string | null;
  page?: (pageNo: number) => string;
  calls?: { sandbox: number; page: number[]; cached: boolean[] };
}): Model {
  return {
    name: "test",
    async sandbox({ extra }) {
      a.calls?.cached.push(extra.some((f) => f.name === `cached_${PARSER_FILE}`));
      if (a.calls) a.calls.sandbox++;
      return {
        callMs: 5,
        files: [
          ...(a.rows === null ? [] : [{ name: ROWS_FILE, text: a.rows ?? "" }]),
          {
            name: REPORT_FILE,
            text: JSON.stringify(
              a.report ?? {
                pages: 1,
                rounds: [
                  {
                    round: 1,
                    started_at: 1,
                    ended_at: 2,
                    unparsed_lines: 0,
                    pages_with_zero_rows: [],
                    extracted_rows: 1,
                    failures: 0,
                  },
                ],
                flagged_pages: [],
              },
            ),
          },
          ...(a.program === null ? [] : [{ name: PARSER_FILE, text: a.program ?? "# parser" }]),
        ],
      };
    },
    async page({ pageNo }) {
      a.calls?.page.push(pageNo);
      if (!a.page) throw new Error("no page read in this test");
      return a.page(pageNo);
    },
  };
}
