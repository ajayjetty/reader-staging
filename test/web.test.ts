import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openReader, standInModel } from "../src/index";
import { loadSchema } from "../src/schema";
import { serve } from "../src/web/server";
import { FILES, PARTS, tmp } from "./helpers";

test("the web screen: this machine only, writes only from its own page, a file in and rows out", async () => {
  process.env.READER_MODE = "standin";
  const s = await serve(0, { dataDir: tmp(), quiet: true });
  const at = `http://127.0.0.1:${s.port}`;
  try {
    const page = await fetch(at);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<title>Reader<\/title>/);
    // The page carries no script or style of its own, and its policy allows none: only this origin's own files.
    assert.ok(!/<script(?![^>]*\bsrc=)/.test(html) && !/<style|\sstyle="|\son[a-z]+="/.test(html));
    const policy = page.headers.get("content-security-policy") ?? "";
    assert.ok(
      policy.includes("default-src 'self'") &&
        policy.includes("frame-ancestors 'none'") &&
        !policy.includes("unsafe-inline"),
      policy,
    );
    const script = await fetch(`${at}/app.js`),
      styles = await fetch(`${at}/app.css`);
    assert.deepEqual(
      [script.status, script.headers.get("content-type"), styles.status, styles.headers.get("content-type")],
      [200, "text/javascript; charset=utf-8", 200, "text/css; charset=utf-8"],
    );
    // The script is whole JavaScript (a slip in it leaves a blank screen), and never writes markup from a value.
    const js = await script.text();
    assert.doesNotThrow(() => new Function(`return async () => {${js}}`));
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js));
    const schemas = (await (await fetch(`${at}/api/schemas`)).json()) as {
      standIn: boolean;
      schemas: Array<{ name: string }>;
    };
    assert.equal(schemas.standIn, true);
    assert.ok(schemas.schemas.some((x) => x.name === "price_list"));
    const bytes = readFileSync(join(FILES, "2-stock-export-quorrin.xlsx"));
    const url = `${at}/api/read?schema=price_list&name=2-stock-export-quorrin.xlsx&source=supplier_sheet`;
    assert.equal((await fetch(url, { method: "POST", body: bytes })).status, 403);
    const read = (await (await fetch(url, { method: "POST", headers: { "X-Reader": "1" }, body: bytes })).json()) as {
      status: string;
      rows: unknown[];
    };
    assert.deepEqual([read.status, read.rows.length], ["saved", 8]);
    const rows = (await (await fetch(`${at}/api/rows?schema=price_list`)).json()) as { rows: Array<{ sku: string }> };
    assert.equal(rows.rows.length, 8);
    const csv = await fetch(`${at}/api/export?schema=price_list&format=csv`);
    assert.match(csv.headers.get("content-disposition") ?? "", /price_list\.csv/);
    assert.equal((await csv.text()).trim().split("\n").length, 9);
    // The user's own schema: saved when it is sound, said plainly when it is not.
    const post = (body: string) => fetch(`${at}/api/schema`, { method: "POST", headers: { "X-Reader": "1" }, body });
    assert.equal(
      (
        await post(
          JSON.stringify({ name: "mine", row: "one thing", key: ["id"], fields: [{ name: "id", type: "text" }] }),
        )
      ).status,
      200,
    );
    assert.match(((await (await post("{")).json()) as { error: string }).error, /not whole JSON/);
    assert.match(
      (
        (await (
          await post(
            JSON.stringify({ name: "price_list", row: "r", key: ["a"], fields: [{ name: "a", type: "text" }] }),
          )
        ).json()) as { error: string }
      ).error,
      /starter schema's name/,
    );
    assert.equal((await fetch(`${at}/api/rows?schema=mine`)).status, 200);
    assert.equal((await fetch(`${at}/api/rows?schema=nope`)).status, 400);
    // Where one value came from: its words, its page's text, the other readings.
    const row = rows.rows.find((r) => r.sku === "QH-0301") as unknown as { _reading_id: number };
    const src = (await (
      await fetch(`${at}/api/source?schema=price_list&reading=${row._reading_id}&field=unit_price`)
    ).json()) as { value: number; raw: string; page: number; file: string; pageText: string; readings: unknown[] };
    assert.deepEqual(
      [src.value, src.raw, src.page, src.file, src.readings.length],
      [1204.5, "$1,204.50", 1, "2-stock-export-quorrin.xlsx", 1],
    );
    assert.ok(src.pageText.includes(src.raw));
    assert.equal((await fetch(`${at}/api/source?schema=price_list&reading=${row._reading_id}&field=nope`)).status, 400);
    assert.equal((await fetch(`${at}/api/source?schema=price_list&reading=0&field=sku`)).status, 400);
    // A sheet's value has no box (and here no cell either: the stand-in names none; a read by column map does). A PDF's value has a box and the page's words to draw it on.
    assert.deepEqual(
      [
        (src as unknown as { placed: unknown }).placed,
        (src as unknown as { layout: unknown }).layout,
        (src as unknown as { cell: string | null }).cell,
      ],
      [null, null, null],
    );
    await fetch(`${at}/api/read?schema=price_list&name=1-price-list-brindlewick.pdf`, {
      method: "POST",
      headers: { "X-Reader": "1" },
      body: readFileSync(join(FILES, "1-price-list-brindlewick.pdf")),
    });
    const pdfRow = (
      (await (await fetch(`${at}/api/rows?schema=price_list`)).json()) as {
        rows: Array<{ sku: string; _reading_id: number }>;
      }
    ).rows.find((r) => r.sku === "BW-2003")!;
    const boxed = (await (
      await fetch(`${at}/api/source?schema=price_list&reading=${pdfRow._reading_id}&field=unit_price`)
    ).json()) as {
      raw: string;
      placed: { box: { x: number; by: string } };
      layout: { width: number; runs: unknown[] };
    };
    assert.deepEqual(
      [
        boxed.raw,
        Math.round(boxed.placed.box.x),
        boxed.placed.box.by,
        boxed.layout.width,
        boxed.layout.runs.length > 20,
      ],
      ["Call for quote", 390, "key line", 612, true],
    );
    // A picture of that page, made on this machine from the file as it was given. Only a PDF on file has one.
    const pic = await fetch(`${at}/api/page.png?file=1-price-list-brindlewick.pdf&page=2`);
    const png = Buffer.from(await pic.arrayBuffer());
    assert.deepEqual(
      [pic.status, pic.headers.get("content-type"), png.subarray(1, 4).toString(), png.length > 10_000],
      [200, "image/png", "PNG", true],
    );
    assert.equal((await fetch(`${at}/api/page.png?file=2-stock-export-quorrin.xlsx&page=1`)).status, 400);
    assert.equal((await fetch(`${at}/api/page.png?file=not-on-file.pdf&page=1`)).status, 400);
    assert.equal((await fetch(`${at}/api/page.png?file=1-price-list-brindlewick.pdf&page=0`)).status, 400);
    // THE COLUMN MAP FROM THE SCREEN: a look at the file, a read by the map with no model, and the map kept for the layout.
    const stock = (rows: string) => `Stock list\n\nItem code,Item name,Net price,Ships\n${rows}`;
    const peekOf = async (name: string, text: string) =>
      (await (
        await fetch(`${at}/api/peek?schema=price_list&name=${name}`, {
          method: "POST",
          headers: { "X-Reader": "1" },
          body: text,
        })
      ).json()) as {
        mappable: boolean;
        why?: string;
        sheets: Array<{ separator: string | null; lines: string[][] }>;
        savedMap: unknown;
      };
    const peek = await peekOf("mine.csv", stock("ZX-1,Test bolt,1.50,3 days\nZX-2,Test nut,TBD,1 week\n"));
    assert.deepEqual(
      [peek.mappable, peek.sheets[0].separator, peek.sheets[0].lines[2], peek.savedMap],
      [true, ",", ["Item code", "Item name", "Net price", "Ships"], null],
    );
    assert.equal(
      (await fetch(`${at}/api/peek?schema=price_list&name=mine.csv`, { method: "POST", body: "x" })).status,
      403,
    );
    const map = {
      schema: "price_list",
      columns: {
        sku: "Item code",
        description: "Item name",
        unit_price: { heading: "Net price", unit: "usd_per_each" },
        lead_time: { heading: "Ships", unitWords: { days: "days", week: "weeks" } },
      },
    };
    const byMap = (await (
      await fetch(`${at}/api/read?schema=price_list&name=mine.csv&map=${encodeURIComponent(JSON.stringify(map))}`, {
        method: "POST",
        headers: { "X-Reader": "1" },
        body: stock("ZX-1,Test bolt,1.50,3 days\nZX-2,Test nut,TBD,1 week\n"),
      })
    ).json()) as { status: string; rows: Array<{ cells: Record<string, { value: unknown; raw: string }> }> };
    assert.deepEqual(
      [
        byMap.status,
        byMap.rows.map((r) => [
          r.cells.sku.value,
          r.cells.unit_price.value,
          r.cells.unit_price.raw,
          r.cells.lead_time.value,
        ]),
      ],
      [
        "saved",
        [
          ["ZX-1", 1.5, "1.50", 3],
          ["ZX-2", null, "TBD", 7],
        ],
      ],
    );
    // The next file of that layout is offered the map that read the first.
    assert.deepEqual((await peekOf("next.csv", stock("ZX-9,Other pin,0.75,2 days\n"))).savedMap, map);
    assert.equal(
      (await peekOf("a.pdf", readFileSync(join(FILES, "1-price-list-brindlewick.pdf")) as unknown as string)).mappable,
      false,
    );
    const badMap = await fetch(
      `${at}/api/read?schema=price_list&name=mine.csv&map=${encodeURIComponent(JSON.stringify({ schema: "price_list", columns: { nope: "X" } }))}`,
      { method: "POST", headers: { "X-Reader": "1" }, body: "a,b" },
    );
    assert.match(((await badMap.json()) as { error: string }).error, /names "nope", which is no field/);
    // A PERSON'S OWN WORD, FROM THE SCREEN: correct, confirm, undo, and the list of what needs an eye.
    const say = async (path: string, b: object, header = true) => {
      const r = await fetch(`${at}${path}`, {
        method: "POST",
        headers: header ? { "X-Reader": "1" } : {},
        body: JSON.stringify(b),
      });
      return { status: r.status, ...((await r.json()) as { id?: number; error?: string }) };
    };
    const review = async () =>
      (await (await fetch(`${at}/api/review?schema=price_list`)).json()) as {
        kept: Array<{ row: string; field: string; raw: string }>;
        flagged: Array<{ file: string; flags: string[] }>;
        corrections: Array<{ id: number; kind: string; request: string | null }>;
      };
    const before = await review();
    assert.ok(before.kept.some((k) => k.row === "BW-2003" && k.field === "unit_price" && k.raw === "Call for quote"));
    assert.ok(
      before.flagged.some((f) => f.file === "1-price-list-brindlewick.pdf" && f.flags.some((x) => x.includes("shims"))),
    );
    assert.equal(
      (
        await say(
          "/api/correct",
          { schema: "price_list", key: "BW-2003", field: "unit_price", value: "9.5", unit: "usd_per_each" },
          false,
        )
      ).status,
      403,
    );
    const fixed = await say("/api/correct", {
      schema: "price_list",
      key: "BW-2003",
      field: "unit_price",
      value: "9.5",
      unit: "usd_per_each",
      who: "Sam",
      why: "quoted by phone",
    });
    assert.equal(fixed.status, 200);
    const after = (
      (await (await fetch(`${at}/api/rows?schema=price_list`)).json()) as { rows: Array<Record<string, unknown>> }
    ).rows.find((r) => r.sku === "BW-2003")!;
    assert.deepEqual(
      [after.unit_price, after.unit_price__by, after.unit_price__file],
      [9.5, "corrected", "a person's correction"],
    );
    // It is no longer a value kept as words, so it leaves the list.
    assert.ok(!(await review()).kept.some((k) => k.row === "BW-2003" && k.field === "unit_price"));
    assert.match(
      (await say("/api/correct", { schema: "price_list", key: "BW-2003", field: "unit_price", value: "a lot" }))
        .error ?? "",
      /That correction cannot be used: unit_price "a lot" is not a number/,
    );
    assert.match(
      (await say("/api/correct", { schema: "price_list", key: "BW-2003", field: "sku", value: "X" })).error ?? "",
      /part of the row's key/,
    );
    assert.equal(
      (await say("/api/confirm", { schema: "price_list", key: "BW-3001", field: "unit_price", who: "Sam" })).status,
      200,
    );
    assert.deepEqual((await review()).corrections.map((c) => c.kind).sort(), ["confirm", "correct"]);
    // Each change made from the screen names the request that asked for it, one id per call.
    const asked = (await review()).corrections.map((c) => c.request ?? "");
    assert.ok(asked.every((r) => /^web-[0-9a-f-]{36}$/.test(r)) && asked[0] !== asked[1], asked.join(" "));
    assert.equal((await say("/api/undo", { schema: "price_list", id: fixed.id })).status, 200);
    assert.ok((await review()).kept.some((k) => k.row === "BW-2003" && k.field === "unit_price"));
    // Settle a disagreement from the screen: the survey prints BW-1003 twice; choose the second supplier's price.
    await fetch(`${at}/api/read?schema=price_list&name=3-price-survey.pdf&source=survey`, {
      method: "POST",
      headers: { "X-Reader": "1" },
      body: readFileSync(join(FILES, "3-price-survey.pdf")),
    });
    const settled = await say("/api/settle", {
      schema: "price_list",
      key: "bw-1003",
      field: "unit_price",
      file: "3-price-survey.pdf",
      source: "Pellham-Voss Fittings",
      who: "Sam",
    });
    assert.equal(settled.status, 200);
    const now = (await (await fetch(`${at}/api/rows?schema=price_list`)).json()) as {
      rows: Array<Record<string, unknown>>;
      conflicts: Array<{ rowKey: string; field: string; kind: string; settled?: { who: string } }>;
    };
    assert.deepEqual(
      [
        now.rows.find((r) => r.sku === "BW-1003")!.unit_price__by,
        now.conflicts.find((c) => c.rowKey === "bw-1003" && c.field === "unit_price" && c.kind === "within_file")!
          .settled?.who,
      ],
      ["settled", "Sam"],
    );
    assert.match(
      (await say("/api/settle", { schema: "price_list", key: "bw-1003", field: "unit_price", file: "no-such.pdf" }))
        .error ?? "",
      /states no unit_price for "bw-1003"/,
    );
    assert.equal((await fetch(`${at}/nothing`)).status, 404);
  } finally {
    await s.close();
  }
});

test("health: the screen says whether the store can be read, with a count and no data; a store that cannot be read is a 503 with why", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const s = await serve(0, { reader, quiet: true });
  const at = `http://127.0.0.1:${s.port}/health`;
  try {
    const ok = await fetch(at);
    assert.deepEqual([ok.status, await ok.json()], [200, { ok: true, model: reader.model, files: 0 }]);
    await reader.read({
      file: { name: "a.csv", bytes: Buffer.from("code,cost\nA-1,1\n") },
      schema: PARTS,
      map: { schema: "parts", columns: { sku: "code", price: "cost" } },
    });
    assert.equal(((await (await fetch(at)).json()) as { files: number }).files, 1);
    // The store goes away under the running screen: health says so, it does not answer "ok" or hang.
    reader.close();
    const bad = await fetch(at);
    const body = (await bad.json()) as { ok: boolean; error: string };
    assert.deepEqual([bad.status, body.ok], [503, false]);
    assert.match(body.error, /^the store cannot be read: /);
  } finally {
    await s.close();
  }
});

test("every route refuses a malformed request at the door, in a sentence, with nothing stored and nothing internal shown", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const s = await serve(0, { reader, quiet: true });
  const at = `http://127.0.0.1:${s.port}`;
  const post = (path: string, body: string) => fetch(at + path, { method: "POST", headers: { "X-Reader": "1" }, body });
  const cases: Array<[string, () => Promise<Response>, RegExp]> = [
    ["rows", () => fetch(`${at}/api/rows?schema=nope`), /No schema "nope"/],
    ["review", () => fetch(`${at}/api/review`), /No schema/],
    ["source", () => fetch(`${at}/api/source?schema=price_list&field=nope&reading=1`), /no field/],
    ["source, no row", () => fetch(`${at}/api/source?schema=price_list&field=sku&reading=x`), /not in the table/],
    ["page", () => fetch(`${at}/api/page.png?file=../../etc/passwd&page=1`), /no such page/],
    ["export", () => fetch(`${at}/api/export?schema=price_list&format=xml`), /csv or json/],
    ...["correct", "confirm", "undo", "settle", "comment"].flatMap(
      (r): Array<[string, () => Promise<Response>, RegExp]> => [
        [`${r}, broken JSON`, () => post(`/api/${r}`, "{nope"), /not whole JSON/],
        [`${r}, not an object`, () => post(`/api/${r}`, "[1]"), /right shape/],
        [
          `${r}, a field of the wrong kind`,
          () => post(`/api/${r}`, '{"schema":"price_list","key":{"a":1}}'),
          /right shape \(key\)/,
        ],
        [`${r}, an unknown part`, () => post(`/api/${r}`, '{"schema":"price_list","evil":1}'), /right shape/],
      ],
    ),
    ["schema, broken JSON", () => post("/api/schema", "{nope"), /not whole JSON/],
    ["schema, no shape", () => post("/api/schema", "{}"), /./],
    [
      "schema, SQL in a name",
      () =>
        post(
          "/api/schema",
          '{"name":"x\\";drop table runs;--","row":"r","key":["a"],"fields":[{"name":"a","type":"text"}]}',
        ),
      /./,
    ],
    ["peek", () => post("/api/peek?schema=nope&name=a.csv", "a"), /No schema/],
    ["read, no schema", () => post("/api/read?schema=nope&name=a.csv", "a"), /No schema/],
    ["read, broken map", () => post("/api/read?schema=price_list&name=a.csv&map=%7Bnope", "a"), /not whole JSON/],
  ];
  try {
    for (const [name, ask, said] of cases) {
      const r = await ask();
      const body = (await r.json()) as { error?: string };
      assert.equal(r.status, 400, `${name}: ${JSON.stringify(body)}`);
      assert.match(body.error ?? "", said, name);
      assert.doesNotMatch(body.error ?? "", /SQLITE|node_modules|\bat .*:\d+:\d+|sk-ant/, name);
    }
    assert.equal(reader.documents().length, 0);
    assert.equal(reader.runs().length, 0);
    // A fault inside (here, the store closed under a route) shows one sentence and nothing of what it was.
    reader.close();
    const r = await fetch(`${at}/api/rows?schema=price_list`);
    const b = (await r.json()) as { error: string };
    assert.equal(r.status, 500);
    assert.match(b.error, /^Something went wrong inside Reader/);
  } finally {
    await s.close();
  }
});

/** The screen as a browser builds it, with its own script, against the running server. */
async function screen(at: string) {
  const { JSDOM } = await import("jsdom");
  const html = await (await fetch(at)).text();
  const dom = new JSDOM(html, { url: `${at}/`, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as unknown as Window & { fetch: typeof fetch; eval: (s: string) => unknown };
  w.fetch = (u, o) => fetch(new URL(String(u), `${at}/`), o);
  w.eval(await (await fetch(`${at}/app.js`)).text());
  await new Promise((ok) => setTimeout(ok, 300));
  return dom;
}

test("accessibility: the screen, with rows on it, has no failure of WCAG A or AA that axe can find (contrast is checked below)", async () => {
  const dir = tmp();
  const reader = await openReader({ dataDir: dir, model: standInModel() });
  const schema = loadSchema("price_list");
  await reader.read({ file: join(FILES, "1-price-list-brindlewick.pdf"), schema });
  const s = await serve(0, { reader, quiet: true });
  try {
    const dom = await screen(`http://127.0.0.1:${s.port}`);
    assert.ok(dom.window.document.querySelectorAll("table td").length > 0, "the rows are on the screen");
    const { source } = (await import("axe-core")).default;
    const w = dom.window as unknown as {
      eval: (x: string) => unknown;
      axe: {
        run: (
          c: unknown,
          o: unknown,
        ) => Promise<{ violations: Array<{ id: string; impact: string; nodes: unknown[] }> }>;
      };
      document: unknown;
    };
    w.eval(source);
    const got = await w.axe.run(w.document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      rules: { "color-contrast": { enabled: false } },
    });
    assert.deepEqual(
      Array.from(got.violations, (v) => `${v.impact} ${v.id} (${v.nodes.length})`),
      [],
    );
    dom.window.close();
  } finally {
    await s.close();
    reader.close();
  }
});

test("contrast and phone width: every text colour meets AA on its background in light and dark; nothing is wider than a phone", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "src", "web", "static", "app.css"), "utf8");
  const tokens = (block: string) =>
    Object.fromEntries([...block.matchAll(/--(\w+):\s*(#[0-9a-f]{3,6})/g)].map((m) => [m[1], m[2]]));
  const dark = css.indexOf("@media (prefers-color-scheme: dark)");
  const lum = (hex: string) => {
    const full = hex.length === 4 ? hex.replace(/[0-9a-f]/g, "$&$&") : hex;
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (const t of [tokens(css.slice(0, dark)), tokens(css.slice(dark, css.indexOf("}", css.indexOf("--bad", dark))))])
    for (const [fg, bg] of [
      ["ink", "bg"],
      ["ink", "card"],
      ["soft", "bg"],
      ["soft", "card"],
      ["accent", "bg"],
      ["accent", "card"],
      ["bad", "bg"],
      ["bad", "card"],
      ["warn", "warnbg"],
    ])
      assert.ok(ratio(t[fg], t[bg]) >= 4.5, `${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
  // At a 375 pixel phone less its 16 pixel gutters, no element has a fixed width wider than the page; a table scrolls in its box.
  const html = readFileSync(join(import.meta.dirname, "..", "src", "web", "static", "index.html"), "utf8");
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1"/);
  for (const m of css.matchAll(/(?:^|[\s;{])(?:min-)?width:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 343, m[0]);
  assert.match(css, /overflow-x:\s*auto/);
});

test("tasks 031 and 034: the screen gives each scorecard as its file has it, says so when there is none, and the README's section is made from the same files", async () => {
  const cards = join(import.meta.dirname, "..", "eval", "scorecards");
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const s = await serve(0, { reader, quiet: true });
  const empty = await serve(0, { reader, quiet: true, scorecards: join(tmp(), "none") });
  try {
    const got = (await (await fetch(`http://127.0.0.1:${s.port}/api/scorecards`)).json()) as {
      cards: Array<{ name: string; totals: Record<string, number> }>;
    };
    const onFile = JSON.parse(readFileSync(join(cards, "column-map.json"), "utf8")) as {
      totals: Record<string, number>;
    };
    assert.deepEqual(got.cards.find((c) => c.name === "column-map")?.totals, onFile.totals);
    const dom = await screen(`http://127.0.0.1:${s.port}`);
    const line = [...dom.window.document.querySelectorAll("#scores tbody tr")].find((r) =>
      r.textContent?.startsWith("column-map"),
    );
    assert.deepEqual(
      [...line!.querySelectorAll("td")].slice(3).map((c) => c.textContent),
      ["969", "9", "0", "0", "0", "0", "0"],
    );
    dom.window.close();
    const none = await screen(`http://127.0.0.1:${empty.port}`);
    assert.equal((none.window.document.getElementById("scoresnone") as HTMLElement).hidden, false);
    none.window.close();
  } finally {
    await s.close();
    await empty.close();
    reader.close();
  }
  const { execFileSync } = await import("node:child_process");
  assert.match(
    execFileSync(process.execPath, [join(import.meta.dirname, "..", "scripts", "readme-scores.mjs"), "--check"], {
      encoding: "utf8",
    }),
    /as their JSON has them/,
  );
});

test("tasks 099 and 130: the screen shows what changed between two dates, and /metrics gives counts with no name or value", async () => {
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const schema = loadSchema("price_list");
  const s = await serve(0, { reader, quiet: true });
  const at = `http://127.0.0.1:${s.port}`;
  try {
    const none = await screen(at);
    none.window.close();
    for (const f of ["1-price-list-brindlewick.pdf", "4-price-list-brindlewick-november.pdf"])
      await reader.read({ file: join(FILES, f), schema });
    const want = reader.diff(schema);
    const dom = await screen(at);
    const d = dom.window.document;
    const said = d.getElementById("diffsaid")!.textContent!;
    assert.equal(
      said,
      `${want.appeared.length} appeared, ${want.gone.length} no longer listed, ${want.changed.length} values differ, ${want.unchanged} the same.`,
    );
    assert.equal(d.querySelectorAll("#diff li").length, want.appeared.length + want.gone.length + want.changed.length);
    assert.ok(
      [...d.querySelectorAll("#diff li")].some(
        (l) => l.textContent === "bw-1001 unit price: 0.18 to 0.19 usd_per_each",
      ),
    );
    dom.window.close();
    const bad = await fetch(`${at}/api/diff?schema=price_list&from=1999-01-01`);
    assert.equal(bad.status, 400);
    assert.match(((await bad.json()) as { error: string }).error, /Nothing was read for 1999-01-01/);
    const m = await (await fetch(`${at}/metrics`)).text();
    assert.match(m, /^reader_runs\{status="saved"\} 2$/m);
    assert.match(m, /^reader_files 2$/m);
    assert.match(m, /^reader_readings 19$/m);
    assert.match(m, /^reader_estimated_usd 0$/m);
    assert.doesNotMatch(m, /brindlewick|BW-|bw-/i);
  } finally {
    await s.close();
    reader.close();
  }
});
