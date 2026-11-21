import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { serve } from "../src/web/server";
import { FILES, tmp } from "./helpers";

test("the web screen: this machine only, writes only from its own page, a file in and rows out", async () => {
  process.env.READER_MODE = "standin";
  const s = await serve(0, { dataDir: tmp(), quiet: true });
  const at = `http://127.0.0.1:${s.port}`;
  try {
    const page = await fetch(at);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<title>Reader<\/title>/);
    // The page's own script is whole JavaScript (a slip in it leaves a blank screen and no other test would see it).
    assert.doesNotThrow(() => new Function(`return async () => {${/<script>([\s\S]*)<\/script>/.exec(html)![1]}}`));
    assert.match(page.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
    const schemas = await (await fetch(`${at}/api/schemas`)).json() as { standIn: boolean; schemas: Array<{ name: string }> };
    assert.equal(schemas.standIn, true);
    assert.ok(schemas.schemas.some((x) => x.name === "price_list"));
    const bytes = readFileSync(join(FILES, "2-stock-export-quorrin.xlsx"));
    const url = `${at}/api/read?schema=price_list&name=2-stock-export-quorrin.xlsx&source=supplier_sheet`;
    assert.equal((await fetch(url, { method: "POST", body: bytes })).status, 403);
    const read = await (await fetch(url, { method: "POST", headers: { "X-Reader": "1" }, body: bytes })).json() as { status: string; rows: unknown[] };
    assert.deepEqual([read.status, read.rows.length], ["saved", 8]);
    const rows = await (await fetch(`${at}/api/rows?schema=price_list`)).json() as { rows: Array<{ sku: string }> };
    assert.equal(rows.rows.length, 8);
    const csv = await fetch(`${at}/api/export?schema=price_list&format=csv`);
    assert.match(csv.headers.get("content-disposition") ?? "", /price_list\.csv/);
    assert.equal((await csv.text()).trim().split("\n").length, 9);
    // The user's own schema: saved when it is sound, said plainly when it is not.
    const post = (body: string) => fetch(`${at}/api/schema`, { method: "POST", headers: { "X-Reader": "1" }, body });
    assert.equal((await post(JSON.stringify({ name: "mine", row: "one thing", key: ["id"], fields: [{ name: "id", type: "text" }] }))).status, 200);
    assert.match(((await (await post("{")).json()) as { error: string }).error, /not whole JSON/);
    assert.match(((await (await post(JSON.stringify({ name: "price_list", row: "r", key: ["a"], fields: [{ name: "a", type: "text" }] }))).json()) as { error: string }).error, /starter schema's name/);
    assert.equal((await fetch(`${at}/api/rows?schema=mine`)).status, 200);
    assert.equal((await fetch(`${at}/api/rows?schema=nope`)).status, 400);
    // Where one value came from: its words, its page's text, the other readings.
    const row = rows.rows.find((r) => r.sku === "QH-0301") as unknown as { _reading_id: number };
    const src = await (await fetch(`${at}/api/source?schema=price_list&reading=${row._reading_id}&field=unit_price`)).json() as { value: number; raw: string; page: number; file: string; pageText: string; readings: unknown[] };
    assert.deepEqual([src.value, src.raw, src.page, src.file, src.readings.length], [1204.5, "$1,204.50", 1, "2-stock-export-quorrin.xlsx", 1]);
    assert.ok(src.pageText.includes(src.raw));
    assert.equal((await fetch(`${at}/api/source?schema=price_list&reading=${row._reading_id}&field=nope`)).status, 400);
    assert.equal((await fetch(`${at}/api/source?schema=price_list&reading=0&field=sku`)).status, 400);
    assert.equal((await fetch(`${at}/nothing`)).status, 404);
  } finally { await s.close(); }
});
