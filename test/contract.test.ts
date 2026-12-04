import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkContracts, parseUsual } from "../src/contract";
import { openReader } from "../src/index";
import { loadSchema } from "../src/schema";
import type { AnswerKey } from "../src/score";
import { fakeModel, tmp } from "./helpers";

const ROOT = join(import.meta.dirname, "..");
const schema = loadSchema("contract_terms");
const usual = parseUsual(JSON.parse(readFileSync(join(ROOT, "examples", "contracts", "usual.json"), "utf8")), schema);
const v = (value: string | number | boolean | null, raw?: string, unit: string | null = null) => ({
  value,
  unit,
  basis: null,
  raw: raw ?? (value == null ? "Not stated" : String(value)),
  page: value == null ? null : 2,
});
/** A made-up contract's terms as the model would hand them back. */
const terms = (ref: string, o: Record<string, ReturnType<typeof v>> = {}) =>
  JSON.stringify({
    page: 1,
    contract_ref: v(ref),
    counterparty: v("Made-up Supplies Ltd"),
    ends_on: v("2027-12-31"),
    auto_renews: v(false, "will not renew"),
    notice_days: v(60, "sixty days", "days"),
    payment_days: v(30, "thirty (30) days", "days"),
    annual_value: v(120000, "$120,000", "usd"),
    price_increase_pct: v(2, "2%"),
    liability_cap: v(500000, "$500,000", "usd"),
    governing_law: v("England and Wales"),
    termination_for_convenience: v(true, "either party may terminate"),
    ...o,
  });

test("plan build 14: every term that differs from the user's own rules is listed, with the words as printed and the page", async () => {
  const rows = [
    terms("MSA-001"),
    terms("MSA-002", {
      payment_days: v(60, "sixty days", "days"),
      auto_renews: v(true, "renews for successive one-year terms"),
      ends_on: v(null),
    }),
    terms("MSA-003", { governing_law: v("Delaware"), liability_cap: v(50000, "$50,000", "usd") }),
  ].join("\n");
  const reader = await openReader({ dataDir: tmp(), model: fakeModel({ rows }) });
  await reader.read({ file: { name: "contracts.txt", bytes: Buffer.from("made-up") }, schema });
  const shown = reader.rows(schema).map((r) => ({
    key: String(r._key),
    file: String(r._file),
    cells: Object.fromEntries(
      schema.fields.map((f) => [
        f.name,
        {
          value: r[f.name] as never,
          unit: (r[`${f.name}__unit`] as string) ?? null,
          basis: null,
          raw: String(r[`${f.name}__raw`]),
          page: r[`${f.name}__page`] as number,
        },
      ]),
    ),
  }));
  const found = checkContracts(schema, shown, usual);
  reader.close();
  assert.deepEqual(
    found.map((x) => [x.contract, x.field, x.value, x.raw, x.page, x.usual, x.from]),
    [
      ["msa-002", "ends_on", null, "Not stated", null, "stated", "your rule"],
      ["msa-002", "auto_renews", true, "renews for successive one-year terms", 2, "false", "your rule"],
      ["msa-002", "payment_days", 60, "sixty days", 2, "at most 30", "your rule"],
      ["msa-003", "liability_cap", 50000, "$50,000", 2, "at least 100000", "your rule"],
      [
        "msa-003",
        "governing_law",
        "Delaware",
        "Delaware",
        2,
        "one of England and Wales, State of New York",
        "your rule",
      ],
    ],
  );
});

test("plan build 14: with no rule for a field, a value is checked against what most of the other contracts say", () => {
  const c = (key: string, law: string | null, days: number) => ({
    key,
    file: `${key}.pdf`,
    cells: { counterparty: v("A"), governing_law: v(law), notice_days: v(days, String(days), "days") },
  });
  const rows = [c("a", "Ontario", 30), c("b", "Ontario", 30), c("c", "Ontario", 30), c("d", "Texas", 30)];
  const found = checkContracts(schema, rows as never, parseUsual({ fields: {} }, schema));
  assert.deepEqual(
    found.map((x) => [x.contract, x.field, x.usual, x.from]),
    [["d", "governing_law", "Ontario, as 3 of the other 3 contracts say", "the other contracts"]],
  );
  // Too few others, or no majority: nothing is called unusual.
  assert.equal(checkContracts(schema, rows.slice(2) as never, parseUsual({ fields: {} }, schema)).length, 0);
  assert.throws(
    () => parseUsual({ fields: { colour: { is: "red" } } }, schema),
    /"colour", which is no field of contract_terms/,
  );
});

test("the answer keys of the three made-up contracts fit the schema, and the check finds what a perfect read should give", () => {
  const dir = join(ROOT, "examples", "contracts");
  const names = schema.fields.map((f) => f.name);
  const rows = ["msa-001", "msa-002", "msa-003"].map((n) => {
    const key = JSON.parse(readFileSync(join(dir, "keys", `${n}.key.json`), "utf8")) as AnswerKey;
    assert.equal(key.schema, schema.name);
    assert.equal(key.rows.length, 1);
    assert.deepEqual(Object.keys(key.rows[0]), names);
    const text = readFileSync(join(dir, key.file), "utf8");
    for (const f of ["contract_ref", "counterparty", "governing_law"])
      assert.ok(text.includes(String(key.rows[0][f])), `${n} prints its ${f}`);
    return {
      key: n,
      file: key.file,
      cells: Object.fromEntries(names.map((f) => [f, v(key.rows[0][f] as string | number | boolean | null)])),
    };
  });
  assert.deepEqual(
    checkContracts(schema, rows, usual).map((x) => [x.contract, x.field, x.value]),
    [
      ["msa-002", "ends_on", null],
      ["msa-002", "auto_renews", true],
      ["msa-002", "payment_days", 60],
      ["msa-002", "annual_value", 310000],
      ["msa-002", "price_increase_pct", 5],
      ["msa-002", "liability_cap", 50000],
      ["msa-002", "governing_law", "State of Delaware"],
    ],
  );
});
