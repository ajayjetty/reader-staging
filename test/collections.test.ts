import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { disputedKeys, drafts, overdueOn } from "../src/collections";
import { openReader, standInModel } from "../src/index";
import { loadSchema } from "../src/schema";
import { tmp } from "./helpers";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dirname, "..");
const schema = loadSchema("invoices_due");

async function register() {
  const dataDir = tmp();
  const reader = await openReader({ dataDir, model: standInModel() });
  const r = await reader.read({
    file: join(ROOT, "examples", "collections", "register.csv"),
    schema,
    map: JSON.parse(readFileSync(join(ROOT, "examples", "collections", "register.map.json"), "utf8")),
  });
  assert.equal(r.status, "saved");
  return { reader, dataDir };
}

test("plan build 15: the overdue invoices on a day, from what is on file; an amount printed as words is checked first, not drafted", async () => {
  const { reader } = await register();
  const rows = reader.rows(schema);
  const { overdue, checkFirst } = overdueOn(rows, "2026-12-04", disputedKeys(schema, reader.conflicts(schema)));
  reader.close();
  // Paid (1003), not yet due (1004, 1006) and words where a figure goes (1006) are not drafted.
  assert.deepEqual(
    overdue.map((o) => [o.invoice, o.daysLate, o.amount, o.unit, o.printed]),
    [
      ["INV-1005", 76, 3000, "usd", "3000.00"],
      ["INV-1001", 64, 1250, "usd", "1,250.00"],
      ["INV-1002", 34, 480, "usd", "480.00"],
    ],
  );
  assert.deepEqual(checkFirst, []);
  // Later, INV-1006 is overdue too, but its amount is printed as words: checked first, never drafted.
  assert.deepEqual(overdueOn(rows, "2026-12-25", new Set()).checkFirst, [
    { invoice: "INV-1006", why: 'the amount is printed as "TBC", not a figure' },
  ]);
  // Counted from a day before any is due, nothing is overdue.
  assert.deepEqual(overdueOn(rows, "2026-09-01", new Set()).overdue, []);
});

test("plan build 15: one draft per customer, firmer as it gets later, every figure from the file; none is sent", () => {
  const o = (invoice: string, customer: string, due: string, daysLate: number, amount: number) => ({
    invoice,
    customer,
    email: null,
    due,
    daysLate,
    amount,
    unit: "usd",
    printed: String(amount),
    file: "r.csv",
  });
  const d = drafts(
    [
      o("A-1", "Made-up Ltd", "2026-10-01", 64, 1250),
      o("A-2", "Made-up Ltd", "2026-10-31", 34, 480),
      o("B-1", "Other Made-up", "2026-11-20", 14, 90),
    ],
    "Sam",
    "2026-12-04",
  );
  assert.deepEqual(
    d.map((x) => [x.customer, x.subject]),
    [
      ["Made-up Ltd", "2 invoices past due"],
      ["Other Made-up", "Invoice B-1 past due"],
    ],
  );
  assert.match(d[0].body, /more than 60 days past due/);
  assert.match(d[0].body, /- A-1: 1250\.00 USD, due 2026-10-01 \(64 days ago\)/);
  assert.match(d[0].body, /In all: 1730\.00 USD, as of 2026-12-04\./);
  assert.match(d[1].body, /A friendly reminder/);
  // Nothing in Reader can send a message: no mail, no web request, in this file or the command.
  for (const f of ["src/collections.ts", "src/cli.ts"])
    assert.doesNotMatch(readFileSync(join(ROOT, f), "utf8"), /nodemailer|smtp|sendMail|fetch\(|https?\.request/);
});

test("plan build 15: reader collections writes drafts and says nothing was sent; an invoice in dispute is checked first", async () => {
  const { reader, dataDir } = await register();
  // A second file says INV-1002 was paid: the files disagree, so no reminder goes out for it.
  await reader.read({
    file: {
      name: "bank.csv",
      bytes: Buffer.from(
        "Invoice,Customer,Email,Issued,Due,Owed (USD),Paid\nINV-1002,Made-up Builders Ltd,accounts@example.com,2026-10-01,2026-10-31,0.00,2026-11-28\n",
      ),
    },
    schema,
    map: JSON.parse(readFileSync(join(ROOT, "examples", "collections", "register.map.json"), "utf8")),
  });
  reader.close();
  const out = join(tmp(), "drafts");
  const r = spawnSync(
    process.execPath,
    [join(ROOT, "bin", "reader.mjs"), "collections", "--as-of", "2026-12-04", "--from", "Sam", "--out", out],
    {
      encoding: "utf8",
      env: { ...process.env, READER_DATA: dataDir, READER_MODE: "standin", ANTHROPIC_API_KEY: "" },
    },
  );
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check first: INV-1002: files disagree on this invoice; settle that first/);
  assert.match(r.stdout, /Nothing was sent\.$/m);
  const files = readdirSync(out).sort();
  assert.deepEqual(files, ["Made-up-Builders-Ltd.draft.txt", "Quillon-Made-up-Studio.draft.txt"]);
  const text = readFileSync(join(out, files[1]), "utf8");
  assert.match(text, /^DRAFT\. NOT SENT: Reader sends nothing\./);
  assert.match(text, /To: \(no address on file\)/);
  const refused = spawnSync(process.execPath, [join(ROOT, "bin", "reader.mjs"), "collections"], {
    encoding: "utf8",
    env: { ...process.env, READER_DATA: dataDir },
  });
  assert.match(refused.stderr, /Say the day to count from/);
});
