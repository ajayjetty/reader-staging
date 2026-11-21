/**
 * THE STORE, ON LOCAL DISK: one SQLite file and a folder of the original files, under one data folder (.reader by default).
 * No hosted service is needed. A document's rows are saved in ONE TRANSACTION: any failure rolls the whole document back.
 *
 * What is kept:
 *   documents, pages        each file once (by the hash of its bytes), its text page by page
 *   parsers                 the parser kept for a layout and a schema
 *   runs                    every read: what happened, how long each stage took, every flag
 *   readings                every row every file gave, whole ({value, unit, basis, raw, page} per field): the history
 *   rows_<schema>           the table to query: one row per key, each field from the most trusted reading that states it
 *                           (trust.ts), typed columns, each with its unit, basis, raw words, page, cell (for a sheet) and file beside it
 *   conflicts               where two readings of one row disagree, in one file or across files, and which shows
 *   held                    a hand-back held for review (nothing of it is in rows_<schema> until it is released)
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { keyOf, NOT_STATED, notStated, type Cell, type Row } from "./handback";
import type { Page } from "./pages";
import { schemaHash, type Field, type Schema } from "./schema";
import { compareTrust, differingFields, whyShown, type Candidate } from "./trust";
import { extOf } from "./text";
import { boxOf, type Box, type PageRuns } from "./pdfwords";
import { estimateUsd, type Usage } from "./model/prices";

export type Conflict = { kind: "within_file" | "across_files"; rowKey: string; field: string; shown: { file: string; source: string | null; value: Cell["value"]; unit: string | null; raw: string; page: number | null };
  other: { file: string; source: string | null; value: Cell["value"]; unit: string | null; raw: string; page: number | null }; why: string };
export type Saved = { /** The file's own rows kept (the same row printed twice counts once). */ stored: number; readings: number; sameRowTwice: number; /** The rows in the schema's table now. */ tableRows: number; conflicts: Conflict[] };
export type RunPatch = Partial<{ status: string; cacheHit: boolean; rounds: number; pages: number; fingerprint: string | null; fallbackPages: number[]; flags: string[]; timings: Record<string, unknown>;
  rowsExtracted: number; rowsStored: number; statedRows: number | null; failedWhy: string; message: string; usage: Usage }>;

const q = (name: string) => `"${name}"`;
const sqlType = (f: Field) => (f.type === "number" ? "REAL" : f.type === "integer" || f.type === "boolean" ? "INTEGER" : "TEXT");
const today = () => new Date().toISOString().slice(0, 10);

export class Store {
  readonly db: DatabaseSync;
  readonly dir: string;

  constructor(dataDir?: string) {
    this.dir = resolve(dataDir ?? process.env.READER_DATA ?? ".reader");
    mkdirSync(join(this.dir, "files"), { recursive: true });
    this.db = new DatabaseSync(join(this.dir, "reader.db"));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sha256 TEXT NOT NULL UNIQUE, bytes INTEGER NOT NULL, pages INTEGER, stored_as TEXT NOT NULL, added_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pages (doc_id INTEGER NOT NULL, page_no INTEGER NOT NULL, text TEXT NOT NULL, label TEXT, PRIMARY KEY (doc_id, page_no));
      CREATE TABLE IF NOT EXISTS parsers (id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL, schema_hash TEXT NOT NULL, program TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, last_used_at TEXT, fixed_at TEXT, heading_key TEXT, UNIQUE (fingerprint, schema_hash));
      CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, schema TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, cache_hit INTEGER, rounds INTEGER, pages INTEGER,
        fingerprint TEXT, fallback_pages TEXT, flags TEXT, timings TEXT, rows_extracted INTEGER, rows_stored INTEGER, stated_rows INTEGER, failed_why TEXT, message TEXT, started_at TEXT NOT NULL, finished_at TEXT, usage TEXT, est_cost_usd REAL);
      CREATE TABLE IF NOT EXISTS readings (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, row_key TEXT, doc_id INTEGER NOT NULL, run_id INTEGER NOT NULL, page INTEGER, stated_source TEXT, source_kind TEXT,
        observed_on TEXT NOT NULL, from_fallback INTEGER NOT NULL, dup INTEGER NOT NULL DEFAULT 0, cells TEXT NOT NULL, extras TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS readings_key ON readings (schema, row_key);
      CREATE TABLE IF NOT EXISTS conflicts (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, kind TEXT NOT NULL, row_key TEXT NOT NULL, field TEXT NOT NULL, doc_id INTEGER NOT NULL, detail TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS page_runs (doc_id INTEGER NOT NULL, page_no INTEGER NOT NULL, width REAL NOT NULL, height REAL NOT NULL, runs TEXT NOT NULL, PRIMARY KEY (doc_id, page_no));
      CREATE TABLE IF NOT EXISTS held (run_id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, schema TEXT NOT NULL, payload TEXT NOT NULL);
    `);
    // A store made by an earlier version gets the columns added since.
    const have = new Set((this.db.prepare("PRAGMA table_info(runs)").all() as Array<{ name: string }>).map((c) => c.name));
    for (const [col, type] of [["usage", "TEXT"], ["est_cost_usd", "REAL"]]) if (!have.has(col)) this.db.exec(`ALTER TABLE runs ADD COLUMN ${col} ${type}`);
    if (!(this.db.prepare("PRAGMA table_info(documents)").all() as Array<{ name: string }>).some((c) => c.name === "given_name")) this.db.exec("ALTER TABLE documents ADD COLUMN given_name TEXT");
    if (!(this.db.prepare("PRAGMA table_info(parsers)").all() as Array<{ name: string }>).some((c) => c.name === "heading_key")) this.db.exec("ALTER TABLE parsers ADD COLUMN heading_key TEXT");
    if (!(this.db.prepare("PRAGMA table_info(pages)").all() as Array<{ name: string }>).some((c) => c.name === "label")) this.db.exec("ALTER TABLE pages ADD COLUMN label TEXT");
  }

  close(): void { this.db.close(); }

  /** Everything inside runs in one transaction; a throw rolls all of it back. */
  inOneTransaction<T>(run: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const out = run(); this.db.exec("COMMIT"); return out; }
    catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }

  /** A file kept once, by the hash of its bytes: its original bytes on disk, its row. The same bytes again are the same document. */
  addDocument(given: string, bytes: Buffer, pdfPages: number | null): { id: number; seenBefore: boolean; /** The name it is kept under: its own, or its own with a number when another file already has that name. */ name: string } {
    const sha = createHash("sha256").update(bytes).digest("hex");
    const had = this.db.prepare("SELECT id, name FROM documents WHERE sha256 = ?").get(sha) as { id: number; name: string } | undefined;
    if (had) return { id: had.id, seenBefore: true, name: had.name };
    // TWO DIFFERENT FILES WITH ONE NAME (this month's prices.xlsx and last month's): each value's source names its file, so the
    // name must say which. The second is kept as "prices (2).xlsx", the third as "prices (3).xlsx". The file's own name is kept too.
    const taken = this.db.prepare("SELECT 1 FROM documents WHERE name = ?");
    const dot = given.lastIndexOf(".");
    let name = given;
    for (let n = 2; taken.get(name); n++) name = dot > 0 ? `${given.slice(0, dot)} (${n})${given.slice(dot)}` : `${given} (${n})`;
    const ext = extOf(given);
    const storedAs = `${sha}${ext ? `.${ext}` : ""}`;
    const path = join(this.dir, "files", storedAs);
    if (!existsSync(path)) writeFileSync(path, bytes);
    const r = this.db.prepare("INSERT INTO documents (name, given_name, sha256, bytes, pages, stored_as, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(name, given, sha, bytes.length, pdfPages, storedAs, new Date().toISOString());
    return { id: Number(r.lastInsertRowid), seenBefore: false, name };
  }

  storePages(docId: number, pages: Page[]): void {
    const put = this.db.prepare("INSERT INTO pages (doc_id, page_no, text, label) VALUES (?, ?, ?, ?) ON CONFLICT (doc_id, page_no) DO UPDATE SET text = excluded.text, label = excluded.label");
    this.inOneTransaction(() => { for (const p of pages) put.run(docId, p.pageNo, p.text, p.label ?? null); });
  }

  /** The parser kept for this layout and schema: by the layout's fingerprint, or failing that by its row of headings (pages.ts headingKeyOf), the newest used. */
  cachedParser(fingerprint: string, schema: Schema, headingKey?: string | null): { id: number; program: string; by: "fingerprint" | "headings" } | null {
    const exact = this.db.prepare("SELECT id, program FROM parsers WHERE fingerprint = ? AND schema_hash = ?").get(fingerprint, schemaHash(schema)) as { id: number; program: string } | undefined;
    if (exact) return { ...exact, by: "fingerprint" };
    const near = headingKey ? (this.db.prepare("SELECT id, program FROM parsers WHERE heading_key = ? AND schema_hash = ? ORDER BY last_used_at DESC, id DESC LIMIT 1").get(headingKey, schemaHash(schema)) as { id: number; program: string } | undefined) : undefined;
    return near ? { ...near, by: "headings" } : null;
  }

  /** The parser kept for its layout and schema: a new one made, a kept one put right when the model fixed it, its use counted. */
  keepParser(fingerprint: string, schema: Schema, program: string, hit: { id: number; program: string } | null, headingKey?: string | null): number {
    const now = new Date().toISOString();
    if (hit) {
      const fixed = program !== hit.program;
      this.db.prepare(`UPDATE parsers SET uses = uses + 1, last_used_at = ?${fixed ? ", program = ?, fixed_at = ?" : ""} WHERE id = ?`).run(...(fixed ? [now, program, now, hit.id] : [now, hit.id]));
      return hit.id;
    }
    const r = this.db.prepare(`INSERT INTO parsers (fingerprint, schema_hash, program, uses, created_at, last_used_at, heading_key) VALUES (?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT (fingerprint, schema_hash) DO UPDATE SET program = excluded.program, uses = uses + 1, last_used_at = excluded.last_used_at RETURNING id`).get(fingerprint, schemaHash(schema), program, now, now, headingKey ?? null) as { id: number };
    return r.id;
  }

  startRun(docId: number, schema: Schema, model: string): number {
    return Number(this.db.prepare("INSERT INTO runs (doc_id, schema, model, status, started_at) VALUES (?, ?, ?, 'running', ?)").run(docId, schema.name, model, new Date().toISOString()).lastInsertRowid);
  }

  patchRun(id: number, p: RunPatch, finished = false): void {
    const cols: Record<string, unknown> = {
      status: p.status, cache_hit: p.cacheHit == null ? undefined : Number(p.cacheHit), rounds: p.rounds, pages: p.pages, fingerprint: p.fingerprint,
      fallback_pages: p.fallbackPages && JSON.stringify(p.fallbackPages), flags: p.flags && JSON.stringify(p.flags), timings: p.timings && JSON.stringify(p.timings),
      rows_extracted: p.rowsExtracted, rows_stored: p.rowsStored, stated_rows: p.statedRows, failed_why: p.failedWhy, message: p.message, usage: p.usage && JSON.stringify(p.usage), est_cost_usd: p.usage ? estimateUsd(p.usage) : undefined, finished_at: finished ? new Date().toISOString() : undefined,
    };
    const set = Object.entries(cols).filter(([, v]) => v !== undefined);
    if (set.length) this.db.prepare(`UPDATE runs SET ${set.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...set.map(([, v]) => v as never), id);
  }

  runs(limit = 50, id?: number): Array<Record<string, unknown>> {
    return (this.db.prepare(`SELECT r.*, d.name AS file FROM runs r JOIN documents d ON d.id = r.doc_id WHERE (? IS NULL OR r.id = ?) ORDER BY r.id DESC LIMIT ?`).all(id ?? null, id ?? null, limit) as Array<Record<string, unknown>>)
      .map((r) => ({ ...r, flags: JSON.parse(String(r.flags ?? "[]")), fallback_pages: JSON.parse(String(r.fallback_pages ?? "[]")), timings: JSON.parse(String(r.timings ?? "{}")), usage: r.usage ? JSON.parse(String(r.usage)) : null }));
  }

  /** The table a schema's rows are saved in. Made on first use; a field added to the schema later gets its columns added. */
  tableOf(schema: Schema): string { return `rows_${schema.name}`; }
  ensureTable(schema: Schema): void {
    const t = q(this.tableOf(schema));
    const fieldCols = (f: Field) => [`${q(f.name)} ${sqlType(f)}`, `${q(`${f.name}__unit`)} TEXT`, `${q(`${f.name}__basis`)} TEXT`, `${q(`${f.name}__raw`)} TEXT`, `${q(`${f.name}__page`)} INTEGER`, `${q(`${f.name}__cell`)} TEXT`, `${q(`${f.name}__file`)} TEXT`];
    this.db.exec(`CREATE TABLE IF NOT EXISTS ${t} (_reading_id INTEGER PRIMARY KEY, _key TEXT, _doc_id INTEGER NOT NULL, _file TEXT NOT NULL, _page INTEGER, _source TEXT, _source_kind TEXT, _observed_on TEXT NOT NULL,
      _from_fallback INTEGER NOT NULL, _extras TEXT NOT NULL, ${schema.fields.flatMap(fieldCols).join(", ")})`);
    // A row is found by its key on every save: without this, saving a large file looks through the whole table once per row.
    this.db.exec(`CREATE INDEX IF NOT EXISTS ${q(`${this.tableOf(schema)}_key`)} ON ${t} (_key)`);
    const have = new Set((this.db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).map((c) => c.name));
    for (const f of schema.fields) for (const col of fieldCols(f)) if (!have.has(col.split('"')[1])) this.db.exec(`ALTER TABLE ${t} ADD COLUMN ${col}`);
  }

  /**
   * ONE DOCUMENT'S ROWS SAVED, in one transaction. A file read again replaces its own earlier readings. The same row twice in
   * the file is kept once (the first printed), each difference recorded. Then, for every row this file touches, the reading
   * that shows is put together across all files, field by field (trust.ts), and written to the schema's table, each difference recorded.
   */
  saveDocument(a: { schema: Schema; docId: number; runId: number; rows: Row[]; fromFallback: boolean[]; observedOn: string | null; sourceKind: string | null }): Saved {
    const { schema, docId } = a;
    const observedOn = a.observedOn ?? today();
    const t = q(this.tableOf(schema));
    const names = new Map<number, string>();
    const nameOf = this.db.prepare("SELECT name FROM documents WHERE id = ?");
    const fileOf = (id: number): string => { let n = names.get(id); if (n === undefined) { n = String((nameOf.get(id) as { name: string } | undefined)?.name ?? `document ${id}`); names.set(id, n); } return n; };
    const side = (file: string, source: string | null, c: Cell) => ({ file, source, value: c.value, unit: c.unit, raw: c.raw, page: c.page });
    return this.inOneTransaction(() => {
      this.ensureTable(schema);
      const affected = new Set<string>((this.db.prepare("SELECT DISTINCT row_key FROM readings WHERE schema = ? AND doc_id = ? AND row_key IS NOT NULL").all(schema.name, docId) as Array<{ row_key: string }>).map((r) => r.row_key));
      this.db.prepare("DELETE FROM readings WHERE schema = ? AND doc_id = ?").run(schema.name, docId);
      this.db.prepare("DELETE FROM conflicts WHERE schema = ? AND doc_id = ? AND kind = 'within_file'").run(schema.name, docId);
      this.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ?`).run(docId);
      const conflicts: Conflict[] = [];
      const putConflict = this.db.prepare("INSERT INTO conflicts (schema, kind, row_key, field, doc_id, detail) VALUES (?, ?, ?, ?, ?, ?)");
      const note = (c: Conflict) => { conflicts.push(c); putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c)); };
      const putReading = this.db.prepare("INSERT INTO readings (schema, row_key, doc_id, run_id, page, stated_source, source_kind, observed_on, from_fallback, dup, cells, extras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      const file = fileOf(docId);
      const first = new Map<string, Row>();
      const loose: number[] = [];
      let sameRowTwice = 0;
      a.rows.forEach((row, i) => {
        const key = keyOf(schema, row);
        const before = key != null ? first.get(key) : undefined;
        const id = Number(putReading.run(schema.name, key, docId, a.runId, row.page, row.statedSource, a.sourceKind, observedOn, Number(!!a.fromFallback[i]), Number(!!before), JSON.stringify(row.cells), JSON.stringify(row.extras)).lastInsertRowid);
        if (key == null) { loose.push(id); return; }
        affected.add(key);
        if (!before) { first.set(key, row); return; }
        const differs = differingFields(schema, before.cells, row.cells);
        if (!differs.length) { sameRowTwice++; return; }
        for (const f of differs) note({ kind: "within_file", rowKey: key, field: f, shown: side(file, before.statedSource, before.cells[f]), other: side(file, row.statedSource, row.cells[f]),
          why: "the file prints this row twice with different values; the first printed shows; check which is right" });
      });
      // The reading that shows, for every row this file touches, across all files.
      type R = { id: number; row_key: string | null; doc_id: number; page: number | null; stated_source: string | null; source_kind: string | null; observed_on: string; from_fallback: number; cells: string; extras: string };
      const companions = (f: Field) => [f.name, `${f.name}__unit`, `${f.name}__basis`, `${f.name}__raw`, `${f.name}__page`, `${f.name}__cell`, `${f.name}__file`];
      const cols = ["_reading_id", "_key", "_doc_id", "_file", "_page", "_source", "_source_kind", "_observed_on", "_from_fallback", "_extras", ...schema.fields.flatMap(companions)];
      const putRow = this.db.prepare(`INSERT INTO ${t} (${cols.map(q).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
      const cand = (r: R): Candidate => ({ readingId: r.id, docId: r.doc_id, observedOn: r.observed_on, sourceKind: r.source_kind });
      /**
       * THE ROW THAT SHOWS, FIELD BY FIELD: the readings in trust order (trust.ts); each field is taken from the first reading
       * that states a value for it, so a newer file that leaves a field out does not blank what an older file stated. With no
       * value anywhere, the first reading that printed something there keeps its raw. Each field says which file it is from.
       */
      const show = (ordered: R[]) => {
        const top = ordered[0];
        const cells = ordered.map((r) => JSON.parse(r.cells) as Record<string, Cell>);
        const extras: Record<string, Cell> = {};
        for (const r of ordered) for (const [k, e] of Object.entries(JSON.parse(r.extras) as Record<string, Cell>)) if (!(k in extras)) extras[k] = e;
        putRow.run(top.id, top.row_key, top.doc_id, fileOf(top.doc_id), top.page, top.stated_source, top.source_kind, top.observed_on, top.from_fallback, JSON.stringify(extras),
          ...schema.fields.flatMap((f) => {
            let at = cells.findIndex((c) => c[f.name]?.value != null);
            if (at < 0) at = cells.findIndex((c) => c[f.name] && c[f.name].raw !== NOT_STATED);
            const c = at < 0 ? notStated() : cells[at][f.name];
            return [typeof c.value === "boolean" ? Number(c.value) : c.value, c.unit, c.basis, c.raw, c.page, c.cell ?? null, at < 0 ? null : fileOf(ordered[at].doc_id)];
          }));
        // Where two readings state a field differently: the one that shows, the other, and why.
        for (const f of schema.fields) {
          const stating = ordered.map((r, i) => ({ r, c: cells[i][f.name] })).filter((x) => x.c?.value != null);
          const [w, ...others] = stating;
          for (const o of others) {
            if (o.c.value === w.c.value && (o.c.unit ?? null) === (w.c.unit ?? null)) continue;
            const c: Conflict = { kind: "across_files", rowKey: String(top.row_key), field: f.name, shown: side(fileOf(w.r.doc_id), w.r.stated_source, w.c), other: side(fileOf(o.r.doc_id), o.r.stated_source, o.c), why: whyShown(schema, cand(w.r), cand(o.r)) };
            putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c));
            if (w.r.doc_id === docId || o.r.doc_id === docId) conflicts.push(c);
          }
        }
      };
      const readingsOf = this.db.prepare("SELECT * FROM readings WHERE schema = ? AND row_key = ? AND dup = 0");
      const dropKey = this.db.prepare(`DELETE FROM ${t} WHERE _key = ?`);
      const dropConflicts = this.db.prepare("DELETE FROM conflicts WHERE schema = ? AND row_key = ? AND kind = 'across_files'");
      for (const key of affected) {
        dropKey.run(key);
        dropConflicts.run(schema.name, key);
        const all = readingsOf.all(schema.name, key) as unknown as R[];
        if (!all.length) continue;
        all.sort((x, y) => compareTrust(schema, cand(x), cand(y)));
        show(all);
      }
      // A row with no key (a key field not stated) is never merged with another: it is its own row.
      const one = this.db.prepare("SELECT * FROM readings WHERE id = ?");
      for (const id of loose) show([one.get(id) as unknown as R]);
      const tableRows = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
      return { stored: first.size + loose.length, readings: a.rows.length, sameRowTwice, tableRows, conflicts };
    });
  }

  /** The rows of a schema's table, as they are stored (typed columns, each with its unit, basis, raw and page beside it). */
  rows(schema: Schema): Array<Record<string, unknown>> {
    this.ensureTable(schema);
    return (this.db.prepare(`SELECT * FROM ${q(this.tableOf(schema))} ORDER BY _key IS NULL, _key, _reading_id`).all() as Array<Record<string, unknown>>).map((r) => {
      const out: Record<string, unknown> = { ...r, _extras: JSON.parse(String(r._extras ?? "{}")), _from_fallback: !!r._from_fallback };
      for (const f of schema.fields) if (f.type === "boolean" && r[f.name] != null) out[f.name] = !!r[f.name];
      return out;
    });
  }

  conflicts(schema: Schema): Conflict[] {
    return (this.db.prepare("SELECT detail FROM conflicts WHERE schema = ? ORDER BY row_key, id").all(schema.name) as Array<{ detail: string }>).map((r) => JSON.parse(r.detail) as Conflict);
  }

  /** Every reading of one row, newest first: the history behind the row that shows. */
  history(schema: Schema, rowKey: string): Array<Record<string, unknown>> {
    return (this.db.prepare(`SELECT r.id, d.name AS file, r.page, r.stated_source, r.source_kind, r.observed_on, r.dup, r.cells, r.extras FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key = ? ORDER BY r.observed_on DESC, r.id DESC`)
      .all(schema.name, rowKey) as Array<Record<string, unknown>>).map((r) => ({ ...r, cells: JSON.parse(String(r.cells)), extras: JSON.parse(String(r.extras)) }));
  }

  /** Where the words sit on each page of a PDF (pdfwords.ts), kept so that a value can be boxed on its page later. */
  storeRuns(docId: number, pages: PageRuns[]): void {
    const put = this.db.prepare("INSERT INTO page_runs (doc_id, page_no, width, height, runs) VALUES (?, ?, ?, ?, ?) ON CONFLICT (doc_id, page_no) DO UPDATE SET width = excluded.width, height = excluded.height, runs = excluded.runs");
    this.inOneTransaction(() => { for (const p of pages) put.run(docId, p.pageNo, p.width, p.height, JSON.stringify(p.runs)); });
  }
  runsOf(fileName: string, pageNo: number): PageRuns | null {
    const r = this.db.prepare("SELECT r.width, r.height, r.runs FROM page_runs r JOIN documents d ON d.id = r.doc_id WHERE d.name = ? AND r.page_no = ?").get(fileName, pageNo) as { width: number; height: number; runs: string } | undefined;
    return r ? { pageNo, width: r.width, height: r.height, runs: JSON.parse(r.runs) } : null;
  }
  /** The box of one value on its page: of the row that shows (by its reading id), for one field. Null when the file is no PDF, or the words cannot be settled to one place. */
  boxFor(schema: Schema, readingId: number, field: string): { box: Box; page: PageRuns } | null {
    const row = this.rows(schema).find((r) => r._reading_id === readingId);
    const file = row?.[`${field}__file`] as string | null, pageNo = row?.[`${field}__page`] as number | null, raw = row?.[`${field}__raw`] as string | null;
    if (!row || !file || !pageNo || !raw || raw === NOT_STATED) return null;
    const page = this.runsOf(file, pageNo);
    if (!page) return null;
    const key = schema.key[0];
    // The row's key settles which occurrence, when the key is printed in the same file as the value.
    const box = boxOf(page, raw, row[`${key}__file`] === file ? (row[`${key}__raw`] as string | null) : null);
    return box ? { box, page } : null;
  }

  /** A file's own bytes, as they were given (kept under .reader/files). Null when no file of that name is on file. */
  originalOf(fileName: string): Buffer | null {
    const r = this.db.prepare("SELECT stored_as FROM documents WHERE name = ?").get(fileName) as { stored_as: string } | undefined;
    const path = r ? join(this.dir, "files", r.stored_as) : null;
    return path && existsSync(path) ? readFileSync(path) : null;
  }

  /** The rows one run gave, as they were checked and stored (every printing, a second printing of a row too). Empty once a later read of the same file replaced them. */
  readingsOfRun(runId: number): Row[] {
    return (this.db.prepare("SELECT page, stated_source, cells, extras FROM readings WHERE run_id = ? ORDER BY id").all(runId) as Array<{ page: number | null; stated_source: string | null; cells: string; extras: string }>)
      .map((r) => ({ page: r.page, statedSource: r.stated_source, cells: JSON.parse(r.cells), extras: JSON.parse(r.extras) }));
  }

  /** The text of one page of a file, as it was read (the newest file of that name). Null when it is not on file. */
  pageText(fileName: string, pageNo: number): string | null { return this.pageOf(fileName, pageNo)?.text ?? null; }
  /** The same page with its sheet's name, when it is a sheet of a workbook. */
  pageOf(fileName: string, pageNo: number): { text: string; label: string | null } | null {
    return (this.db.prepare("SELECT p.text, p.label FROM pages p JOIN documents d ON d.id = p.doc_id WHERE d.name = ? AND p.page_no = ? ORDER BY d.id DESC LIMIT 1").get(fileName, pageNo) as { text: string; label: string | null } | undefined) ?? null;
  }

  hold(runId: number, docId: number, schema: Schema, payload: unknown): void {
    this.db.prepare("INSERT OR REPLACE INTO held (run_id, doc_id, schema, payload) VALUES (?, ?, ?, ?)").run(runId, docId, schema.name, JSON.stringify(payload));
  }
  heldOf(runId: number): { docId: number; schema: string; payload: unknown } | null {
    const r = this.db.prepare("SELECT doc_id, schema, payload FROM held WHERE run_id = ?").get(runId) as { doc_id: number; schema: string; payload: string } | undefined;
    return r ? { docId: r.doc_id, schema: r.schema, payload: JSON.parse(r.payload) } : null;
  }
  dropHeld(runId: number): void { this.db.prepare("DELETE FROM held WHERE run_id = ?").run(runId); }
}
