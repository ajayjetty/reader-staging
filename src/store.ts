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
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DEFAULT_DATA, settings } from "./settings";
import { checkCell, keyOf, NOT_STATED, notStated, type Cell, type Row } from "./handback";
import { fingerprintOf, headingKeyOf, type Page } from "./pages";
import { schemaHash, type Field, type Schema } from "./schema";
import { compareTrust, differingFields, whyShown, type Candidate } from "./trust";
import { extOf } from "./text";
import { boxOf, type Box, type PageRuns } from "./pdfwords";
import { estimateUsd, type Usage } from "./model/prices";

export type Conflict = {
  kind: "within_file" | "across_files";
  rowKey: string;
  field: string;
  shown: {
    file: string;
    source: string | null;
    value: Cell["value"];
    unit: string | null;
    raw: string;
    page: number | null;
  };
  other: {
    file: string;
    source: string | null;
    value: Cell["value"];
    unit: string | null;
    raw: string;
    page: number | null;
  };
  why: string;
  /** Set when a person has chosen between these two values (or corrected the field): who, when, and their reason. */ settled?: {
    who: string;
    at: string;
    why: string | null;
  };
};
export type Saved = {
  /** The file's own rows kept (the same row printed twice counts once). */ stored: number;
  readings: number;
  sameRowTwice: number;
  /** The rows in the schema's table now. */ tableRows: number;
  conflicts: Conflict[];
};
export type RunPatch = Partial<{
  status: string;
  cacheHit: boolean;
  rounds: number;
  pages: number;
  fingerprint: string | null;
  fallbackPages: number[];
  flags: string[];
  timings: Record<string, unknown>;
  rowsExtracted: number;
  rowsStored: number;
  statedRows: number | null;
  failedWhy: string;
  message: string;
  usage: Usage;
}>;

const q = (name: string) => `"${name}"`;
/** Every column added to a table since version 0.1.0, in the order it came: [table, column, type]. Only ever added to. */
export const ADDED_COLUMNS: ReadonlyArray<readonly [string, string, string]> = [
  ["runs", "usage", "TEXT"],
  ["runs", "est_cost_usd", "REAL"],
  ["runs", "schema_hash", "TEXT"],
  ["documents", "given_name", "TEXT"],
  ["documents", "text_sha", "TEXT"],
  ["parsers", "heading_key", "TEXT"],
  ["pages", "label", "TEXT"],
  ["readings", "superseded_at", "TEXT"],
];
/** The longest comment taken. A longer one is refused with its length, never cut. */
export const COMMENT_MOST = 2000;
/** What a value's source says when a person, not a file, gave it. */
export const CORRECTION_FILE = "a person's correction";
const sqlType = (f: Field) =>
  f.type === "number" ? "REAL" : f.type === "integer" || f.type === "boolean" ? "INTEGER" : "TEXT";
const today = () => new Date().toISOString().slice(0, 10);

export class Store {
  readonly db: DatabaseSync;
  readonly dir: string;

  constructor(dataDir?: string) {
    this.dir = resolve(dataDir ?? settings.dataDir() ?? DEFAULT_DATA);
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
        observed_on TEXT NOT NULL, from_fallback INTEGER NOT NULL, dup INTEGER NOT NULL DEFAULT 0, cells TEXT NOT NULL, extras TEXT NOT NULL, superseded_at TEXT);
      CREATE INDEX IF NOT EXISTS readings_key ON readings (schema, row_key);
      CREATE TABLE IF NOT EXISTS conflicts (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, kind TEXT NOT NULL, row_key TEXT NOT NULL, field TEXT NOT NULL, doc_id INTEGER NOT NULL, detail TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS page_runs (doc_id INTEGER NOT NULL, page_no INTEGER NOT NULL, width REAL NOT NULL, height REAL NOT NULL, runs TEXT NOT NULL, PRIMARY KEY (doc_id, page_no));
      CREATE TABLE IF NOT EXISTS corrections (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, row_key TEXT NOT NULL, field TEXT NOT NULL, kind TEXT NOT NULL, cell TEXT NOT NULL, was TEXT NOT NULL,
        who TEXT NOT NULL, why TEXT, at TEXT NOT NULL, undone_at TEXT);
      CREATE TABLE IF NOT EXISTS schemas_seen (name TEXT NOT NULL, hash TEXT NOT NULL, body TEXT NOT NULL, first_seen TEXT NOT NULL, PRIMARY KEY (name, hash));
      CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, row_key TEXT NOT NULL, field TEXT NOT NULL, who TEXT NOT NULL, said TEXT NOT NULL, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS held (run_id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, schema TEXT NOT NULL, payload TEXT NOT NULL);
    `);
    // A STORE MADE BY AN EARLIER VERSION IS BROUGHT UP TO DATE BY ADDING, NEVER BY CHANGING OR DROPPING. Every column added
    // since the first version is listed here, once, in the order it came. A column is added only when it is missing, so
    // opening a store twice does nothing the second time, and rows written by an older version stay readable as they are.
    for (const [table, column, type] of ADDED_COLUMNS) {
      const has = (this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).some(
        (c) => c.name === column,
      );
      if (!has) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }

  close(): void {
    this.db.close();
  }

  /** Everything inside runs in one transaction; a throw rolls all of it back. */
  inOneTransaction<T>(run: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = run();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  /** A file kept once, by the hash of its bytes: its original bytes on disk, its row. The same bytes again are the same document. */
  addDocument(
    given: string,
    bytes: Buffer,
    pdfPages: number | null,
  ): {
    id: number;
    seenBefore: boolean;
    /** The name it is kept under: its own, or its own with a number when another file already has that name. */ name: string;
  } {
    const sha = createHash("sha256").update(bytes).digest("hex");
    const had = this.db.prepare("SELECT id, name FROM documents WHERE sha256 = ?").get(sha) as
      { id: number; name: string } | undefined;
    if (had) return { id: had.id, seenBefore: true, name: had.name };
    // TWO DIFFERENT FILES WITH ONE NAME (this month's prices.xlsx and last month's): each value's source names its file, so the
    // name must say which. The second is kept as "prices (2).xlsx", the third as "prices (3).xlsx". The file's own name is kept too.
    const taken = this.db.prepare("SELECT 1 FROM documents WHERE name = ?");
    const dot = given.lastIndexOf(".");
    let name = given;
    for (let n = 2; taken.get(name); n++)
      name = dot > 0 ? `${given.slice(0, dot)} (${n})${given.slice(dot)}` : `${given} (${n})`;
    const ext = extOf(given);
    const storedAs = `${sha}${ext ? `.${ext}` : ""}`;
    const path = join(this.dir, "files", storedAs);
    if (!existsSync(path)) writeFileSync(path, bytes);
    const r = this.db
      .prepare(
        "INSERT INTO documents (name, given_name, sha256, bytes, pages, stored_as, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(name, given, sha, bytes.length, pdfPages, storedAs, new Date().toISOString());
    return { id: Number(r.lastInsertRowid), seenBefore: false, name };
  }

  storePages(docId: number, pages: Page[]): void {
    const put = this.db.prepare(
      "INSERT INTO pages (doc_id, page_no, text, label) VALUES (?, ?, ?, ?) ON CONFLICT (doc_id, page_no) DO UPDATE SET text = excluded.text, label = excluded.label",
    );
    this.inOneTransaction(() => {
      for (const p of pages) put.run(docId, p.pageNo, p.text, p.label ?? null);
    });
  }

  /** The parser kept for this layout and schema: by the layout's fingerprint, or failing that by its row of headings (pages.ts headingKeyOf), the newest used. */
  cachedParser(
    fingerprint: string,
    schema: Schema,
    headingKey?: string | null,
  ): { id: number; program: string; by: "fingerprint" | "headings" } | null {
    const exact = this.db
      .prepare("SELECT id, program FROM parsers WHERE fingerprint = ? AND schema_hash = ?")
      .get(fingerprint, schemaHash(schema)) as { id: number; program: string } | undefined;
    if (exact) return { ...exact, by: "fingerprint" };
    const near = headingKey
      ? (this.db
          .prepare(
            "SELECT id, program FROM parsers WHERE heading_key = ? AND schema_hash = ? ORDER BY last_used_at DESC, id DESC LIMIT 1",
          )
          .get(headingKey, schemaHash(schema)) as { id: number; program: string } | undefined)
      : undefined;
    return near ? { ...near, by: "headings" } : null;
  }

  /** The parser kept for its layout and schema: a new one made, a kept one put right when the model fixed it, its use counted. */
  keepParser(
    fingerprint: string,
    schema: Schema,
    program: string,
    hit: { id: number; program: string } | null,
    headingKey?: string | null,
  ): number {
    const now = new Date().toISOString();
    if (hit) {
      const fixed = program !== hit.program;
      this.db
        .prepare(
          `UPDATE parsers SET uses = uses + 1, last_used_at = ?${fixed ? ", program = ?, fixed_at = ?" : ""} WHERE id = ?`,
        )
        .run(...(fixed ? [now, program, now, hit.id] : [now, hit.id]));
      return hit.id;
    }
    const r = this.db
      .prepare(
        `INSERT INTO parsers (fingerprint, schema_hash, program, uses, created_at, last_used_at, heading_key) VALUES (?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT (fingerprint, schema_hash) DO UPDATE SET program = excluded.program, uses = uses + 1, last_used_at = excluded.last_used_at RETURNING id`,
      )
      .get(fingerprint, schemaHash(schema), program, now, now, headingKey ?? null) as { id: number };
    return r.id;
  }

  startRun(docId: number, schema: Schema, model: string): number {
    const hash = schemaHash(schema),
      now = new Date().toISOString();
    this.db
      .prepare("INSERT OR IGNORE INTO schemas_seen (name, hash, body, first_seen) VALUES (?, ?, ?, ?)")
      .run(schema.name, hash, JSON.stringify(schema), now);
    return Number(
      this.db
        .prepare(
          "INSERT INTO runs (doc_id, schema, schema_hash, model, status, started_at) VALUES (?, ?, ?, ?, 'running', ?)",
        )
        .run(docId, schema.name, hash, model, now).lastInsertRowid,
    );
  }

  /**
   * HOW A SCHEMA HAS CHANGED SINCE IT WAS LAST READ AGAINST: fields added, fields taken away, and fields whose type, unit or
   * list of values is different. Empty when it is the same, or when nothing was read against it before. Earlier readings are
   * never rewritten: they hold what was read under the schema of their day.
   */
  schemaChanges(schema: Schema): string[] {
    const last = this.db
      .prepare(
        "SELECT s.body FROM runs r JOIN schemas_seen s ON s.name = r.schema AND s.hash = r.schema_hash WHERE r.schema = ? AND r.schema_hash IS NOT NULL AND r.schema_hash <> ? ORDER BY r.id DESC LIMIT 1",
      )
      .get(schema.name, schemaHash(schema)) as { body: string } | undefined;
    const newest = this.db
      .prepare("SELECT schema_hash FROM runs WHERE schema = ? AND schema_hash IS NOT NULL ORDER BY id DESC LIMIT 1")
      .get(schema.name) as { schema_hash: string } | undefined;
    if (!last || !newest || newest.schema_hash === schemaHash(schema)) return [];
    const was = JSON.parse(last.body) as Schema,
      out: string[] = [];
    const before = new Map(was.fields.map((f) => [f.name, f])),
      after = new Map(schema.fields.map((f) => [f.name, f]));
    for (const f of schema.fields)
      if (!before.has(f.name)) out.push(`the field "${f.name}" is new; earlier readings do not state it`);
    for (const f of was.fields)
      if (!after.has(f.name))
        out.push(`the field "${f.name}" was taken out; earlier readings still hold it, and it is no longer shown`);
    for (const f of schema.fields) {
      const b = before.get(f.name);
      if (!b) continue;
      if (b.type !== f.type)
        out.push(`"${f.name}" was ${b.type} and is now ${f.type}; earlier readings hold values of the old type`);
      else if ((b.unit ?? null) !== (f.unit ?? null))
        out.push(
          `"${f.name}" was stored in ${b.unit ?? "no unit"} and is now stored in ${f.unit ?? "no unit"}; in the series, earlier figures are converted where the unit table can`,
        );
      else if (JSON.stringify(b.values ?? null) !== JSON.stringify(f.values ?? null))
        out.push(`the list of values for "${f.name}" changed`);
    }
    if (JSON.stringify(was.key) !== JSON.stringify(schema.key))
      out.push(
        `the key was ${was.key.join(" + ")} and is now ${schema.key.join(" + ")}; rows read before are keyed the old way and will not meet rows read now`,
      );
    return out;
  }

  patchRun(id: number, p: RunPatch, finished = false): void {
    const cols: Record<string, unknown> = {
      status: p.status,
      cache_hit: p.cacheHit == null ? undefined : Number(p.cacheHit),
      rounds: p.rounds,
      pages: p.pages,
      fingerprint: p.fingerprint,
      fallback_pages: p.fallbackPages && JSON.stringify(p.fallbackPages),
      flags: p.flags && JSON.stringify(p.flags),
      timings: p.timings && JSON.stringify(p.timings),
      rows_extracted: p.rowsExtracted,
      rows_stored: p.rowsStored,
      stated_rows: p.statedRows,
      failed_why: p.failedWhy,
      message: p.message,
      usage: p.usage && JSON.stringify(p.usage),
      est_cost_usd: p.usage ? estimateUsd(p.usage) : undefined,
      finished_at: finished ? new Date().toISOString() : undefined,
    };
    const set = Object.entries(cols).filter(([, v]) => v !== undefined);
    if (set.length)
      this.db
        .prepare(`UPDATE runs SET ${set.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`)
        .run(...set.map(([, v]) => v as never), id);
  }

  runs(limit = 50, id?: number): Array<Record<string, unknown>> {
    return (
      this.db
        .prepare(
          `SELECT r.*, d.name AS file FROM runs r JOIN documents d ON d.id = r.doc_id WHERE (? IS NULL OR r.id = ?) ORDER BY r.id DESC LIMIT ?`,
        )
        .all(id ?? null, id ?? null, limit) as Array<Record<string, unknown>>
    ).map((r) => ({
      ...r,
      flags: JSON.parse(String(r.flags ?? "[]")),
      fallback_pages: JSON.parse(String(r.fallback_pages ?? "[]")),
      timings: JSON.parse(String(r.timings ?? "{}")),
      usage: r.usage ? JSON.parse(String(r.usage)) : null,
    }));
  }

  /** The table a schema's rows are saved in. Made on first use; a field added to the schema later gets its columns added. */
  tableOf(schema: Schema): string {
    return `rows_${schema.name}`;
  }
  ensureTable(schema: Schema): void {
    const t = q(this.tableOf(schema));
    const fieldCols = (f: Field) => [
      `${q(f.name)} ${sqlType(f)}`,
      `${q(`${f.name}__unit`)} TEXT`,
      `${q(`${f.name}__basis`)} TEXT`,
      `${q(`${f.name}__raw`)} TEXT`,
      `${q(`${f.name}__page`)} INTEGER`,
      `${q(`${f.name}__cell`)} TEXT`,
      `${q(`${f.name}__by`)} TEXT`,
      `${q(`${f.name}__file`)} TEXT`,
    ];
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS ${t} (_reading_id INTEGER PRIMARY KEY, _key TEXT, _doc_id INTEGER NOT NULL, _file TEXT NOT NULL, _page INTEGER, _source TEXT, _source_kind TEXT, _observed_on TEXT NOT NULL,
      _from_fallback INTEGER NOT NULL, _extras TEXT NOT NULL, ${schema.fields.flatMap(fieldCols).join(", ")})`);
    // A row is found by its key on every save: without this, saving a large file looks through the whole table once per row.
    this.db.exec(`CREATE INDEX IF NOT EXISTS ${q(`${this.tableOf(schema)}_key`)} ON ${t} (_key)`);
    const have = new Set(
      (this.db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).map((c) => c.name),
    );
    for (const f of schema.fields)
      for (const col of fieldCols(f))
        if (!have.has(col.split('"')[1])) this.db.exec(`ALTER TABLE ${t} ADD COLUMN ${col}`);
  }

  /**
   * ONE DOCUMENT'S ROWS SAVED, in one transaction. A file read again replaces its own earlier readings. The same row twice in
   * the file is kept once (the first printed), each difference recorded. Then, for every row this file touches, the reading
   * that shows is put together across all files, field by field (trust.ts), and written to the schema's table, each difference recorded.
   */
  saveDocument(a: {
    schema: Schema;
    docId: number;
    runId: number;
    rows: Row[];
    fromFallback: boolean[];
    observedOn: string | null;
    sourceKind: string | null;
  }): Saved {
    const { schema, docId } = a;
    const observedOn = a.observedOn ?? today();
    const t = q(this.tableOf(schema));
    const names = new Map<number, string>();
    const nameOf = this.db.prepare("SELECT name FROM documents WHERE id = ?");
    const fileOf = (id: number): string => {
      let n = names.get(id);
      if (n === undefined) {
        n = String((nameOf.get(id) as { name: string } | undefined)?.name ?? `document ${id}`);
        names.set(id, n);
      }
      return n;
    };
    const side = (file: string, source: string | null, c: Cell) => ({
      file,
      source,
      value: c.value,
      unit: c.unit,
      raw: c.raw,
      page: c.page,
    });
    return this.inOneTransaction(() => {
      this.ensureTable(schema);
      const affected = new Set<string>(
        (
          this.db
            .prepare(
              "SELECT DISTINCT row_key FROM readings WHERE schema = ? AND doc_id = ? AND row_key IS NOT NULL AND superseded_at IS NULL",
            )
            .all(schema.name, docId) as Array<{ row_key: string }>
        ).map((r) => r.row_key),
      );
      // A FILE READ AGAIN DOES NOT WIPE WHAT IT GAVE BEFORE. Its earlier readings are marked as superseded, with when, and
      // stay on file; only the readings not superseded count from here on. (Nothing a read stored is ever deleted by another
      // read. The one thing that deletes readings is a person asking for a file to be forgotten.)
      this.db
        .prepare("UPDATE readings SET superseded_at = ? WHERE schema = ? AND doc_id = ? AND superseded_at IS NULL")
        .run(new Date().toISOString(), schema.name, docId);
      this.db
        .prepare("DELETE FROM conflicts WHERE schema = ? AND doc_id = ? AND kind = 'within_file'")
        .run(schema.name, docId);
      this.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ?`).run(docId);
      const conflicts: Conflict[] = [];
      const putConflict = this.db.prepare(
        "INSERT INTO conflicts (schema, kind, row_key, field, doc_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
      );
      const note = (c: Conflict) => {
        conflicts.push(c);
        putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c));
      };
      const putReading = this.db.prepare(
        "INSERT INTO readings (schema, row_key, doc_id, run_id, page, stated_source, source_kind, observed_on, from_fallback, dup, cells, extras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      const file = fileOf(docId);
      const first = new Map<string, Row>();
      const loose: number[] = [];
      let sameRowTwice = 0;
      a.rows.forEach((row, i) => {
        const key = keyOf(schema, row);
        const before = key != null ? first.get(key) : undefined;
        const id = Number(
          putReading.run(
            schema.name,
            key,
            docId,
            a.runId,
            row.page,
            row.statedSource,
            a.sourceKind,
            observedOn,
            Number(!!a.fromFallback[i]),
            Number(!!before),
            JSON.stringify(row.cells),
            JSON.stringify(row.extras),
          ).lastInsertRowid,
        );
        if (key == null) {
          loose.push(id);
          return;
        }
        affected.add(key);
        if (!before) {
          first.set(key, row);
          return;
        }
        const differs = differingFields(schema, before.cells, row.cells);
        if (!differs.length) {
          sameRowTwice++;
          return;
        }
        for (const f of differs)
          note({
            kind: "within_file",
            rowKey: key,
            field: f,
            shown: side(file, before.statedSource, before.cells[f]),
            other: side(file, row.statedSource, row.cells[f]),
            why: "the file prints this row twice with different values; the first printed shows; check which is right",
          });
      });
      // The row that shows, for every row this file touches, across all files (projection, below).
      const project = this.projection(schema, docId, conflicts);
      for (const key of affected) project.key(key);
      // A row with no key (a key field not stated) is never merged with another: it is its own row.
      for (const id of loose) project.loose(id);
      const tableRows = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
      return { stored: first.size + loose.length, readings: a.rows.length, sameRowTwice, tableRows, conflicts };
    });
  }

  /**
   * THE ROW THAT SHOWS, FIELD BY FIELD. The readings of a row in trust order (trust.ts); each field is taken from the first
   * reading that states a value for it, so a newer file that leaves a field out does not blank what an older file stated. With
   * no value anywhere, the first reading that printed something there keeps its raw. Each field says which file it is from.
   *
   * A PERSON'S CORRECTION OUTRANKS EVERY FILE. Where someone has corrected a field, the correction shows, whatever any file
   * says, now or later; each file that states something else is recorded as disagreeing with it. Where someone has confirmed
   * a value ("I checked this"), the field says so for as long as that same value shows; if a later file makes another value
   * show, the mark comes off and the change is recorded. A correction never alters a reading: every file's reading is kept.
   */
  private projection(schema: Schema, docId: number, conflicts: Conflict[]) {
    const t = q(this.tableOf(schema));
    const names = new Map<number, string>();
    const nameOf = this.db.prepare("SELECT name FROM documents WHERE id = ?");
    const fileOf = (id: number): string => {
      let n = names.get(id);
      if (n === undefined) {
        n = String((nameOf.get(id) as { name: string } | undefined)?.name ?? `document ${id}`);
        names.set(id, n);
      }
      return n;
    };
    const side = (file: string, source: string | null, c: Cell) => ({
      file,
      source,
      value: c.value,
      unit: c.unit,
      raw: c.raw,
      page: c.page,
    });
    const putConflict = this.db.prepare(
      "INSERT INTO conflicts (schema, kind, row_key, field, doc_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
    );
    type R = {
      id: number;
      row_key: string | null;
      doc_id: number;
      page: number | null;
      stated_source: string | null;
      source_kind: string | null;
      observed_on: string;
      from_fallback: number;
      cells: string;
      extras: string;
    };
    const companions = (f: Field) => [
      f.name,
      `${f.name}__unit`,
      `${f.name}__basis`,
      `${f.name}__raw`,
      `${f.name}__page`,
      `${f.name}__cell`,
      `${f.name}__file`,
      `${f.name}__by`,
    ];
    const cols = [
      "_reading_id",
      "_key",
      "_doc_id",
      "_file",
      "_page",
      "_source",
      "_source_kind",
      "_observed_on",
      "_from_fallback",
      "_extras",
      ...schema.fields.flatMap(companions),
    ];
    const putRow = this.db.prepare(
      `INSERT INTO ${t} (${cols.map(q).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    );
    const cand = (r: R): Candidate => ({
      readingId: r.id,
      docId: r.doc_id,
      observedOn: r.observed_on,
      sourceKind: r.source_kind,
    });
    const fixesOf = this.db.prepare(
      "SELECT id, field, kind, cell, who, at FROM corrections WHERE schema = ? AND row_key = ? AND undone_at IS NULL ORDER BY id",
    );
    const same = (x: Cell, y: Cell) => x.value === y.value && (x.unit ?? null) === (y.unit ?? null);
    const record = (c: Conflict, mine: boolean) => {
      putConflict.run(schema.name, c.kind, c.rowKey, c.field, docId, JSON.stringify(c));
      if (mine) conflicts.push(c);
    };
    const show = (ordered: R[]) => {
      const top = ordered[0];
      const cells = ordered.map((r) => JSON.parse(r.cells) as Record<string, Cell>);
      const extras: Record<string, Cell> = {};
      for (const r of ordered)
        for (const [k, e] of Object.entries(JSON.parse(r.extras) as Record<string, Cell>))
          if (!(k in extras)) extras[k] = e;
      // The newest correction or confirmation of each field that has not been undone.
      const fixes = new Map<string, { kind: string; cell: Cell; who: string; at: string }>();
      if (top.row_key != null)
        for (const f of fixesOf.all(schema.name, top.row_key) as Array<{
          field: string;
          kind: string;
          cell: string;
          who: string;
          at: string;
        }>)
          fixes.set(f.field, { kind: f.kind, cell: JSON.parse(f.cell) as Cell, who: f.who, at: f.at });
      putRow.run(
        top.id,
        top.row_key,
        top.doc_id,
        fileOf(top.doc_id),
        top.page,
        top.stated_source,
        top.source_kind,
        top.observed_on,
        top.from_fallback,
        JSON.stringify(extras),
        ...schema.fields.flatMap((f) => {
          let at = cells.findIndex((c) => c[f.name]?.value != null);
          if (at < 0) at = cells.findIndex((c) => c[f.name] && c[f.name].raw !== NOT_STATED);
          const read = at < 0 ? notStated() : cells[at][f.name];
          const fix = fixes.get(f.name);
          if (fix?.kind === "correct") {
            const c = fix.cell;
            return [
              typeof c.value === "boolean" ? Number(c.value) : c.value,
              c.unit,
              c.basis,
              c.raw,
              null,
              null,
              CORRECTION_FILE,
              "corrected",
            ];
          }
          // Settled: a person chose one file's value. It shows as that file's value, from that file, marked as their choice.
          if (fix?.kind === "settle") {
            const c = fix.cell as Cell & { file?: string };
            return [
              typeof c.value === "boolean" ? Number(c.value) : c.value,
              c.unit,
              c.basis,
              c.raw,
              c.page,
              c.cell ?? null,
              c.file ?? null,
              "settled",
            ];
          }
          const confirmed = fix?.kind === "confirm" && same(fix.cell, read);
          return [
            typeof read.value === "boolean" ? Number(read.value) : read.value,
            read.unit,
            read.basis,
            read.raw,
            read.page,
            read.cell ?? null,
            at < 0 ? null : fileOf(ordered[at].doc_id),
            confirmed ? "confirmed" : null,
          ];
        }),
      );
      for (const f of schema.fields) {
        const stating = ordered.map((r, i) => ({ r, c: cells[i][f.name] })).filter((x) => x.c?.value != null);
        const fix = fixes.get(f.name);
        const day = fix ? fix.at.slice(0, 10) : "";
        if (fix?.kind === "correct" || fix?.kind === "settle") {
          // Every file that states something other than the person's value disagrees with it; the person's value shows.
          const chosen =
            fix.kind === "settle"
              ? side(
                  String((fix.cell as Cell & { file?: string }).file ?? CORRECTION_FILE),
                  (fix.cell as Cell & { source?: string | null }).source ?? null,
                  fix.cell,
                )
              : side(CORRECTION_FILE, fix.who, fix.cell);
          // A choice between two printings in ONE file is already on record as that file's own disagreement; it is not recorded twice.
          for (const o of stating)
            if (!same(fix.cell, o.c) && !(fix.kind === "settle" && fileOf(o.r.doc_id) === chosen.file))
              record(
                {
                  kind: "across_files",
                  rowKey: String(top.row_key),
                  field: f.name,
                  shown: chosen,
                  other: side(fileOf(o.r.doc_id), o.r.stated_source, o.c),
                  why:
                    fix.kind === "settle"
                      ? `${fix.who} chose this value on ${day}; it shows until that choice is undone`
                      : `${fix.who} corrected this on ${day}; a person's correction shows over every file`,
                },
                o.r.doc_id === docId || docId < 0,
              );
          continue;
        }
        const [w, ...others] = stating;
        // A value someone confirmed, where another value shows now: said, so the confirmation is not silently lost.
        if (fix?.kind === "confirm" && w && !same(fix.cell, w.c))
          record(
            {
              kind: "across_files",
              rowKey: String(top.row_key),
              field: f.name,
              shown: side(fileOf(w.r.doc_id), w.r.stated_source, w.c),
              other: side(CORRECTION_FILE, fix.who, fix.cell),
              why: `${fix.who} confirmed the other value on ${day}; a file read since shows this one; check which is right`,
            },
            w.r.doc_id === docId || docId < 0,
          );
        // Where two readings state a field differently: the one that shows, the other, and why.
        for (const o of others ?? []) {
          if (same(o.c, w.c)) continue;
          record(
            {
              kind: "across_files",
              rowKey: String(top.row_key),
              field: f.name,
              shown: side(fileOf(w.r.doc_id), w.r.stated_source, w.c),
              other: side(fileOf(o.r.doc_id), o.r.stated_source, o.c),
              why: whyShown(schema, cand(w.r), cand(o.r)),
            },
            w.r.doc_id === docId || o.r.doc_id === docId,
          );
        }
      }
    };
    const readingsOf = this.db.prepare(
      "SELECT * FROM readings WHERE schema = ? AND row_key = ? AND dup = 0 AND superseded_at IS NULL",
    );
    const dropKey = this.db.prepare(`DELETE FROM ${t} WHERE _key = ?`);
    const dropConflicts = this.db.prepare(
      "DELETE FROM conflicts WHERE schema = ? AND row_key = ? AND kind = 'across_files'",
    );
    const one = this.db.prepare("SELECT * FROM readings WHERE id = ?");
    return {
      /** One keyed row put together again from all its readings and its corrections. */
      key: (key: string) => {
        dropKey.run(key);
        dropConflicts.run(schema.name, key);
        const all = readingsOf.all(schema.name, key) as unknown as R[];
        if (!all.length) return;
        all.sort((x, y) => compareTrust(schema, cand(x), cand(y)));
        show(all);
      },
      /** A row with no key is its own row. */
      loose: (id: number) => show([one.get(id) as unknown as R]),
    };
  }

  /**
   * A PERSON CORRECTS A VALUE. The value is checked against its field like any other (a price must be a number in a unit the
   * field takes); one that does not fit is refused with the reason. A figure given with no unit keeps the unit that shows: the
   * person is putting the figure right, not the unit. The correction is kept with who made it, when and why,
   * and what was showing before. No reading is changed. Returns the correction's number, for undoing it.
   */
  correct(
    schema: Schema,
    rowKey: string,
    field: string,
    given: { value: unknown; unit?: string | null; basis?: string | null },
    by: { who?: string; why?: string } = {},
  ): number {
    return this.fix("correct", schema, rowKey, field, given, by);
  }
  /** A PERSON CONFIRMS THE VALUE THAT SHOWS ("I checked this"). It is marked for as long as that same value shows. */
  confirm(schema: Schema, rowKey: string, field: string, by: { who?: string; why?: string } = {}): number {
    return this.fix("confirm", schema, rowKey, field, null, by);
  }
  /**
   * A PERSON SETTLES A DISAGREEMENT by choosing which file's value shows: the one stated by the named file (and, for a file
   * that prints the row twice, by the named source inside it). The choice is kept with who, when and why, and with the values
   * it was chosen over, so that a value no file had stated at the time is not counted as settled by it. It can be undone.
   */
  settle(
    schema: Schema,
    rowKey: string,
    field: string,
    pick: { file: string; source?: string | null },
    by: { who?: string; why?: string } = {},
  ): number {
    this.ensureTable(schema);
    const key = rowKey.trim().toLowerCase();
    if (!schema.fields.some((x) => x.name === field)) throw new Error(`"${field}" is no field of ${schema.name}.`);
    const readings = this.db
      .prepare(
        "SELECT r.stated_source, r.cells, d.name AS file FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key = ? AND r.superseded_at IS NULL ORDER BY r.id",
      )
      .all(schema.name, key) as Array<{ stated_source: string | null; cells: string; file: string }>;
    if (!readings.length) throw new Error(`There is no row "${rowKey}" in ${this.tableOf(schema)}.`);
    const stating = readings
      .map((r) => ({
        file: r.file,
        source: r.stated_source,
        cell: (JSON.parse(r.cells) as Record<string, Cell>)[field],
      }))
      .filter((r) => r.cell?.value != null);
    const chosen = stating.find((r) => r.file === pick.file && (pick.source == null || r.source === pick.source));
    if (!chosen)
      throw new Error(
        `"${pick.file}"${pick.source ? ` (${pick.source})` : ""} states no ${field} for "${rowKey}". The files that do: ${Array.from(new Set(stating.map((r) => `${r.file}${r.source ? ` (${r.source})` : ""}`))).join(", ") || "none"}.`,
      );
    const over = stating
      .filter((r) => r.cell.value !== chosen.cell.value || (r.cell.unit ?? null) !== (chosen.cell.unit ?? null))
      .map((r) => ({ value: r.cell.value, unit: r.cell.unit ?? null }));
    if (!over.length)
      throw new Error(
        `Every file that states ${field} for "${rowKey}" states the same value; there is nothing to settle.`,
      );
    const row = this.db.prepare(`SELECT * FROM ${q(this.tableOf(schema))} WHERE _key = ?`).get(key) as Record<
      string,
      unknown
    >;
    const showing = {
      value: row[field] ?? null,
      unit: row[`${field}__unit`] ?? null,
      basis: row[`${field}__basis`] ?? null,
      raw: row[`${field}__raw`] ?? NOT_STATED,
      page: row[`${field}__page`] ?? null,
    };
    return this.inOneTransaction(() => {
      const id = Number(
        this.db
          .prepare(
            "INSERT INTO corrections (schema, row_key, field, kind, cell, was, who, why, at) VALUES (?, ?, ?, 'settle', ?, ?, ?, ?, ?)",
          )
          .run(
            schema.name,
            key,
            field,
            JSON.stringify({ ...chosen.cell, file: chosen.file, source: chosen.source, over }),
            JSON.stringify(showing),
            (by.who ?? "").trim() || "a person",
            (by.why ?? "").trim() || null,
            new Date().toISOString(),
          ).lastInsertRowid,
      );
      this.projection(schema, -1, []).key(key);
      return id;
    });
  }
  private fix(
    kind: "correct" | "confirm",
    schema: Schema,
    rowKey: string,
    field: string,
    given: { value: unknown; unit?: string | null; basis?: string | null } | null,
    by: { who?: string; why?: string },
  ): number {
    this.ensureTable(schema);
    const key = rowKey.trim().toLowerCase();
    const f = schema.fields.find((x) => x.name === field);
    if (!f) throw new Error(`"${field}" is no field of ${schema.name}.`);
    if (schema.key.includes(field))
      throw new Error(
        `"${field}" is part of the row's key and cannot be corrected: it is what says which row this is. Read a file with the right ${field}, or correct the file.`,
      );
    const row = this.db.prepare(`SELECT * FROM ${q(this.tableOf(schema))} WHERE _key = ?`).get(key) as
      Record<string, unknown> | undefined;
    if (!row) throw new Error(`There is no row "${rowKey}" in ${this.tableOf(schema)}.`);
    const showing: Cell = {
      value: f.type === "boolean" && row[field] != null ? !!row[field] : ((row[field] as Cell["value"]) ?? null),
      unit: (row[`${field}__unit`] as string | null) ?? null,
      basis: (row[`${field}__basis`] as string | null) ?? null,
      raw: String(row[`${field}__raw`] ?? NOT_STATED),
      page: (row[`${field}__page`] as number | null) ?? null,
    };
    let cell = showing;
    if (kind === "confirm") {
      if (showing.value == null)
        throw new Error(`${field} of "${rowKey}" shows no value, so there is nothing to confirm. Correct it instead.`);
    } else {
      const flags: string[] = [];
      const said = given!.value === null ? "none" : String(given!.value);
      // A correction to "no value" is allowed: it says the file was wrong to state one. Its raw is the person's own words.
      cell =
        given!.value === null
          ? { value: null, unit: null, basis: null, raw: "Corrected to no value", page: null }
          : checkCell(
              f,
              {
                value: given!.value,
                unit: given!.unit ?? showing.unit ?? f.unit ?? (f.units?.length === 1 ? f.units[0] : null),
                basis: given!.basis ?? showing.basis ?? null,
                raw: said,
                page: null,
              },
              null,
              "the correction",
              flags,
            );
      if (flags.length || (given!.value !== null && cell.value == null))
        throw new Error(
          `That correction cannot be used: ${(flags[0] ?? `${said} is not a value this field takes`).replace(/^the correction: /, "").replace(/; stored as none with its raw .*$/, "")}.`,
        );
      cell = { ...cell, page: null };
    }
    return this.inOneTransaction(() => {
      const id = Number(
        this.db
          .prepare(
            "INSERT INTO corrections (schema, row_key, field, kind, cell, was, who, why, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(
            schema.name,
            key,
            field,
            kind,
            JSON.stringify(cell),
            JSON.stringify(showing),
            (by.who ?? "").trim() || "a person",
            (by.why ?? "").trim() || null,
            new Date().toISOString(),
          ).lastInsertRowid,
      );
      this.projection(schema, -1, []).key(key);
      return id;
    });
  }
  /**
   * EVERY UNDISPUTED VALUE OF ONE FILE CONFIRMED IN ONE GO. A value is confirmed when it shows from that file, is a typed value
   * (words kept with no value are not), is not already corrected, settled or confirmed, and is not part of a disagreement
   * nobody has settled. Everything else is left for a person to look at one by one, and counted. The key's own fields are not
   * confirmed: they are what says which row it is.
   */
  confirmFile(
    schema: Schema,
    fileName: string,
    by: { who?: string; why?: string } = {},
  ): { confirmed: number; left: Array<{ row: string; field: string; why: string }> } {
    if (!this.db.prepare("SELECT 1 FROM documents WHERE name = ?").get(fileName))
      throw new Error(`There is no file named "${fileName}" on file.`);
    const open = new Set(
      this.conflicts(schema)
        .filter((c) => !c.settled)
        .map((c) => `${c.rowKey}\u001f${c.field}`),
    );
    const left: Array<{ row: string; field: string; why: string }> = [];
    let confirmed = 0;
    for (const row of this.rows(schema)) {
      if (row._key == null) continue;
      for (const f of schema.fields) {
        if (schema.key.includes(f.name) || row[`${f.name}__file`] !== fileName) continue;
        const where = { row: String(row._key), field: f.name };
        if (row[f.name] == null) {
          if (row[`${f.name}__raw`] !== NOT_STATED)
            left.push({ ...where, why: `the file prints "${row[`${f.name}__raw`]}", which is no typed value` });
          continue;
        }
        if (row[`${f.name}__by`]) continue;
        if (open.has(`${row._key}\u001f${f.name}`)) {
          left.push({ ...where, why: "another reading disagrees and nobody has settled it" });
          continue;
        }
        this.confirm(schema, String(row._key), f.name, by);
        confirmed++;
      }
    }
    return { confirmed, left };
  }
  /** A NOTE LEFT ON A VALUE, for whoever looks at it next. It changes nothing about the value. */
  comment(schema: Schema, rowKey: string, field: string, said: string, who?: string): number {
    const key = rowKey.trim().toLowerCase(),
      text = said.trim();
    if (!schema.fields.some((x) => x.name === field)) throw new Error(`"${field}" is no field of ${schema.name}.`);
    if (!text) throw new Error("A comment needs some words.");
    if (text.length > COMMENT_MOST)
      throw new Error(`A comment is at most ${COMMENT_MOST} characters; this one is ${text.length}. Shorten it.`);
    this.ensureTable(schema);
    if (!this.db.prepare(`SELECT 1 FROM ${q(this.tableOf(schema))} WHERE _key = ?`).get(key))
      throw new Error(`There is no row "${rowKey}" in ${this.tableOf(schema)}.`);
    return Number(
      this.db
        .prepare("INSERT INTO comments (schema, row_key, field, who, said, at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(schema.name, key, field, (who ?? "").trim() || "a person", text, new Date().toISOString()).lastInsertRowid,
    );
  }
  /** The comments on a schema's values, oldest first; on one row, or on one field of it, when asked. */
  comments(
    schema: Schema,
    rowKey?: string,
    field?: string,
  ): Array<{ id: number; rowKey: string; field: string; who: string; said: string; at: string }> {
    return (
      this.db
        .prepare(
          "SELECT id, row_key, field, who, said, at FROM comments WHERE schema = ? AND (? IS NULL OR row_key = ?) AND (? IS NULL OR field = ?) ORDER BY id",
        )
        .all(
          schema.name,
          rowKey?.trim().toLowerCase() ?? null,
          rowKey?.trim().toLowerCase() ?? null,
          field ?? null,
          field ?? null,
        ) as Array<{ id: number; row_key: string; field: string; who: string; said: string; at: string }>
    ).map((c) => ({ id: c.id, rowKey: c.row_key, field: c.field, who: c.who, said: c.said, at: c.at }));
  }
  /** A correction or confirmation taken back. It stays on the record, marked as undone; the row goes back to what the files say. */
  undoCorrection(schema: Schema, id: number): void {
    const c = this.db
      .prepare("SELECT row_key, undone_at FROM corrections WHERE id = ? AND schema = ?")
      .get(id, schema.name) as { row_key: string; undone_at: string | null } | undefined;
    if (!c) throw new Error(`There is no correction ${id} for ${schema.name}.`);
    if (c.undone_at) throw new Error(`Correction ${id} was already undone.`);
    this.inOneTransaction(() => {
      this.db.prepare("UPDATE corrections SET undone_at = ? WHERE id = ?").run(new Date().toISOString(), id);
      this.projection(schema, -1, []).key(c.row_key);
    });
  }
  /** Every correction and confirmation of a schema's rows, newest first, the undone ones too. */
  corrections(schema: Schema): Array<{
    id: number;
    rowKey: string;
    field: string;
    kind: "correct" | "confirm" | "settle";
    value: Cell["value"];
    unit: string | null;
    /** For a choice between files: the file whose value was chosen. */ file: string | null;
    was: Cell;
    who: string;
    why: string | null;
    at: string;
    undoneAt: string | null;
  }> {
    return (
      this.db.prepare("SELECT * FROM corrections WHERE schema = ? ORDER BY id DESC").all(schema.name) as Array<
        Record<string, unknown>
      >
    ).map((r) => {
      const cell = JSON.parse(String(r.cell)) as Cell & { file?: string };
      return {
        id: Number(r.id),
        rowKey: String(r.row_key),
        field: String(r.field),
        kind: r.kind as "correct" | "confirm" | "settle",
        value: cell.value,
        unit: cell.unit,
        file: cell.file ?? null,
        was: JSON.parse(String(r.was)) as Cell,
        who: String(r.who),
        why: (r.why as string | null) ?? null,
        at: String(r.at),
        undoneAt: (r.undone_at as string | null) ?? null,
      };
    });
  }

  /** The rows of a schema's table, as they are stored (typed columns, each with its unit, basis, raw and page beside it). */
  rows(schema: Schema): Array<Record<string, unknown>> {
    this.ensureTable(schema);
    return (
      this.db
        .prepare(`SELECT * FROM ${q(this.tableOf(schema))} ORDER BY _key IS NULL, _key, _reading_id`)
        .all() as Array<Record<string, unknown>>
    ).map((r) => {
      const out: Record<string, unknown> = {
        ...r,
        _extras: JSON.parse(String(r._extras ?? "{}")),
        _from_fallback: !!r._from_fallback,
      };
      for (const f of schema.fields) if (f.type === "boolean" && r[f.name] != null) out[f.name] = !!r[f.name];
      return out;
    });
  }

  conflicts(schema: Schema): Conflict[] {
    // A person's correction settles every disagreement on its field. A person's choice between files settles the disagreements
    // with the values it was chosen over; a value stated by a file read since is a new disagreement, and stays open.
    const fixes = new Map<
      string,
      {
        kind: string;
        cell: Cell & { over?: Array<{ value: Cell["value"]; unit: string | null }> };
        who: string;
        at: string;
        why: string | null;
      }
    >();
    for (const f of this.db
      .prepare(
        "SELECT row_key, field, kind, cell, who, at, why FROM corrections WHERE schema = ? AND undone_at IS NULL AND kind IN ('correct', 'settle') ORDER BY id",
      )
      .all(schema.name) as Array<{
      row_key: string;
      field: string;
      kind: string;
      cell: string;
      who: string;
      at: string;
      why: string | null;
    }>)
      fixes.set(`${f.row_key}\u001f${f.field}`, {
        kind: f.kind,
        cell: JSON.parse(f.cell),
        who: f.who,
        at: f.at,
        why: f.why,
      });
    return (
      this.db.prepare("SELECT detail FROM conflicts WHERE schema = ? ORDER BY row_key, id").all(schema.name) as Array<{
        detail: string;
      }>
    ).map((r) => {
      const c = JSON.parse(r.detail) as Conflict;
      const fix = fixes.get(`${c.rowKey}\u001f${c.field}`);
      if (!fix) return c;
      const covered =
        fix.kind === "correct" ||
        [c.shown, c.other].every(
          (x) =>
            (x.value === fix.cell.value && (x.unit ?? null) === (fix.cell.unit ?? null)) ||
            (fix.cell.over ?? []).some((o) => o.value === x.value && (o.unit ?? null) === (x.unit ?? null)),
        );
      return covered ? { ...c, settled: { who: fix.who, at: fix.at, why: fix.why } } : c;
    });
  }

  /**
   * Every reading of one row, newest first: the history behind the row that shows. With `superseded`, the readings a later
   * read of the same file replaced are given too, each with when it was superseded: what a file said the first time it was
   * read is never lost.
   */
  history(schema: Schema, rowKey: string, opts: { superseded?: boolean } = {}): Array<Record<string, unknown>> {
    return (
      this.db
        .prepare(
          `SELECT r.id, d.name AS file, r.page, r.stated_source, r.source_kind, r.observed_on, r.dup, r.superseded_at, r.cells, r.extras FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key = ? AND (? = 1 OR r.superseded_at IS NULL) ORDER BY r.observed_on DESC, r.id DESC`,
        )
        .all(schema.name, rowKey, opts.superseded ? 1 : 0) as Array<Record<string, unknown>>
    ).map((r) => ({ ...r, cells: JSON.parse(String(r.cells)), extras: JSON.parse(String(r.extras)) }));
  }

  /** Where the words sit on each page of a PDF (pdfwords.ts), kept so that a value can be boxed on its page later. */
  storeRuns(docId: number, pages: PageRuns[]): void {
    const put = this.db.prepare(
      "INSERT INTO page_runs (doc_id, page_no, width, height, runs) VALUES (?, ?, ?, ?, ?) ON CONFLICT (doc_id, page_no) DO UPDATE SET width = excluded.width, height = excluded.height, runs = excluded.runs",
    );
    this.inOneTransaction(() => {
      for (const p of pages) put.run(docId, p.pageNo, p.width, p.height, JSON.stringify(p.runs));
    });
  }
  runsOf(fileName: string, pageNo: number): PageRuns | null {
    const r = this.db
      .prepare(
        "SELECT r.width, r.height, r.runs FROM page_runs r JOIN documents d ON d.id = r.doc_id WHERE d.name = ? AND r.page_no = ?",
      )
      .get(fileName, pageNo) as { width: number; height: number; runs: string } | undefined;
    return r ? { pageNo, width: r.width, height: r.height, runs: JSON.parse(r.runs) } : null;
  }
  /** The box of one value on its page: of the row that shows (by its reading id), for one field. Null when the file is no PDF, or the words cannot be settled to one place. */
  boxFor(schema: Schema, readingId: number, field: string): { box: Box; page: PageRuns } | null {
    const row = this.rows(schema).find((r) => r._reading_id === readingId);
    const file = row?.[`${field}__file`] as string | null,
      pageNo = row?.[`${field}__page`] as number | null,
      raw = row?.[`${field}__raw`] as string | null;
    if (!row || !file || !pageNo || !raw || raw === NOT_STATED) return null;
    const page = this.runsOf(file, pageNo);
    if (!page) return null;
    const key = schema.key[0];
    // The row's key settles which occurrence, when the key is printed in the same file as the value.
    const box = boxOf(page, raw, row[`${key}__file`] === file ? (row[`${key}__raw`] as string | null) : null);
    return box ? { box, page } : null;
  }

  /**
   * A DOCUMENT FORGOTTEN: the file's own bytes, its pages and words, every reading taken from it, its runs and anything held
   * from it are deleted, and every row it fed is put together again from the files that are left (a row no other file states
   * is gone). A person's corrections of those rows are kept: they are the person's, not the file's. One transaction: all of it
   * or none. Returns what was deleted. This cannot be undone; the file would have to be read again.
   */
  forget(fileName: string): { file: string; readings: number; rowsGone: number; schemas: string[] } {
    const doc = this.db.prepare("SELECT id, stored_as FROM documents WHERE name = ?").get(fileName) as
      { id: number; stored_as: string } | undefined;
    if (!doc) throw new Error(`There is no file named "${fileName}" on file.`);
    const touched = this.db.prepare("SELECT schema, row_key FROM readings WHERE doc_id = ?").all(doc.id) as Array<{
      schema: string;
      row_key: string | null;
    }>;
    const names = Array.from(new Set(touched.map((t) => t.schema)));
    // Each schema as it was last read against: needed to put its rows together again.
    const schemas = names.map((n) => {
      const b = this.db
        .prepare("SELECT body FROM schemas_seen WHERE name = ? ORDER BY first_seen DESC LIMIT 1")
        .get(n) as { body: string } | undefined;
      if (!b)
        throw new Error(
          `The schema "${n}" this file was read against is not on file, so its rows cannot be put together again. Read any file against that schema once, then forget this one.`,
        );
      return JSON.parse(b.body) as Schema;
    });
    const out = this.inOneTransaction(() => {
      let rowsGone = 0;
      const readings = Number(this.db.prepare("DELETE FROM readings WHERE doc_id = ?").run(doc.id).changes);
      for (const schema of schemas) {
        this.ensureTable(schema);
        const t = q(this.tableOf(schema));
        const before = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
        this.db.prepare(`DELETE FROM ${t} WHERE _doc_id = ? AND _key IS NULL`).run(doc.id);
        this.db
          .prepare("DELETE FROM conflicts WHERE schema = ? AND doc_id = ? AND kind = 'within_file'")
          .run(schema.name, doc.id);
        const project = this.projection(schema, -1, []);
        for (const key of new Set(
          touched.filter((x) => x.schema === schema.name && x.row_key != null).map((x) => x.row_key as string),
        ))
          project.key(key);
        rowsGone += before - Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
      }
      for (const table of ["pages", "page_runs", "held", "runs"])
        this.db.prepare(`DELETE FROM ${table} WHERE doc_id = ?`).run(doc.id);
      this.db.prepare("DELETE FROM documents WHERE id = ?").run(doc.id);
      return { file: fileName, readings, rowsGone, schemas: names };
    });
    // The bytes go last, once the record of them is gone; if this fails the file is an orphan on disk, never a ghost in the data.
    rmSync(join(this.dir, "files", doc.stored_as), { force: true });
    return out;
  }
  /**
   * THE SAME REPORT, SAVED TWICE: two files whose bytes differ (exported again, saved by another program) and whose text is the
   * same. The text's hash is kept with the document; this gives the other files on file with that same text. Nothing is
   * removed or merged because of it: the read says so, and the person decides.
   */
  sameText(docId: number, text: string): string[] {
    const sha = createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex");
    this.db.prepare("UPDATE documents SET text_sha = ? WHERE id = ?").run(sha, docId);
    return (
      this.db
        .prepare("SELECT name FROM documents WHERE text_sha = ? AND id <> ? ORDER BY id")
        .all(sha, docId) as Array<{ name: string }>
    ).map((d) => d.name);
  }
  /**
   * A COLUMN MAP KEPT FOR A LAYOUT (and a schema): saved each time a map reads a file, found again for the next file of that
   * layout by its fingerprint, or failing that by its row of headings. Kept as files under the data folder's `maps/`.
   */
  saveMap(schema: Schema, pages: Page[], map: unknown): void {
    const dir = join(this.dir, "maps"),
      head = headingKeyOf(pages);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${fingerprintOf(pages).slice(0, 24)}-${schema.name}.json`), JSON.stringify(map, null, 1));
    if (head) writeFileSync(join(dir, `h-${head.slice(0, 24)}-${schema.name}.json`), JSON.stringify(map, null, 1));
  }
  savedMap(schema: Schema, pages: Page[]): unknown | null {
    const dir = join(this.dir, "maps"),
      head = headingKeyOf(pages);
    const path = [
      join(dir, `${fingerprintOf(pages).slice(0, 24)}-${schema.name}.json`),
      ...(head ? [join(dir, `h-${head.slice(0, 24)}-${schema.name}.json`)] : []),
    ].find((x) => existsSync(x));
    return path ? JSON.parse(readFileSync(path, "utf8")) : null;
  }

  /**
   * A COPY OF EVERYTHING, IN A FOLDER: the database as it stands at this moment (a whole, consistent copy, made by the database
   * itself, safe while Reader is running), the original files, the saved column maps and the user's own schemas. The folder
   * must not hold a backup already. To restore, point Reader at the copy (READER_DATA), or see restoreBackup.
   */
  backup(to: string): { folder: string; files: number } {
    const dest = resolve(to);
    if (existsSync(join(dest, "reader.db")))
      throw new Error(`"${dest}" already holds a backup. Give a folder that does not.`);
    mkdirSync(dest, { recursive: true });
    this.db.exec(`VACUUM INTO '${join(dest, "reader.db").replace(/'/g, "''")}'`);
    let files = 0;
    for (const part of ["files", "maps", "schemas"])
      if (existsSync(join(this.dir, part))) {
        cpSync(join(this.dir, part), join(dest, part), { recursive: true });
        files += readdirSync(join(dest, part)).length;
      }
    return { folder: dest, files };
  }

  /** Every file on file, oldest first, with when it was added. */
  documents(): Array<{ name: string; addedAt: string; bytes: number }> {
    return (
      this.db.prepare("SELECT name, added_at, bytes FROM documents ORDER BY id").all() as Array<{
        name: string;
        added_at: string;
        bytes: number;
      }>
    ).map((d) => ({ name: d.name, addedAt: d.added_at, bytes: d.bytes }));
  }

  /** A file's own bytes, as they were given (kept under .reader/files). Null when no file of that name is on file. */
  originalOf(fileName: string): Buffer | null {
    const r = this.db.prepare("SELECT stored_as FROM documents WHERE name = ?").get(fileName) as
      { stored_as: string } | undefined;
    const path = r ? join(this.dir, "files", r.stored_as) : null;
    return path && existsSync(path) ? readFileSync(path) : null;
  }

  /** Every reading that counts today and has a key, with its file's name, in order of key, then date, then when it was read. What the series is built from. */
  keyedReadings(schema: Schema): Array<{
    id: number;
    row_key: string;
    doc_id: number;
    file: string;
    stated_source: string | null;
    source_kind: string | null;
    observed_on: string;
    dup: number;
    cells: Record<string, Cell>;
  }> {
    return (
      this.db
        .prepare(
          "SELECT r.id, r.row_key, r.doc_id, d.name AS file, r.stated_source, r.source_kind, r.observed_on, r.dup, r.cells FROM readings r JOIN documents d ON d.id = r.doc_id WHERE r.schema = ? AND r.row_key IS NOT NULL AND r.superseded_at IS NULL ORDER BY r.row_key, r.observed_on, r.id",
        )
        .all(schema.name) as Array<{
        id: number;
        row_key: string;
        doc_id: number;
        file: string;
        stated_source: string | null;
        source_kind: string | null;
        observed_on: string;
        dup: number;
        cells: string;
      }>
    ).map((r) => ({ ...r, cells: JSON.parse(r.cells) as Record<string, Cell> }));
  }

  /** The rows one run gave, as they were checked and stored (every printing, a second printing of a row too). They stay on file when a later read of the same file replaces them. */
  readingsOfRun(runId: number): Row[] {
    return (
      this.db
        .prepare("SELECT page, stated_source, cells, extras FROM readings WHERE run_id = ? ORDER BY id")
        .all(runId) as Array<{ page: number | null; stated_source: string | null; cells: string; extras: string }>
    ).map((r) => ({
      page: r.page,
      statedSource: r.stated_source,
      cells: JSON.parse(r.cells),
      extras: JSON.parse(r.extras),
    }));
  }

  /** The text of one page of a file, as it was read (the newest file of that name). Null when it is not on file. */
  pageText(fileName: string, pageNo: number): string | null {
    return this.pageOf(fileName, pageNo)?.text ?? null;
  }
  /** The same page with its sheet's name, when it is a sheet of a workbook. */
  pageOf(fileName: string, pageNo: number): { text: string; label: string | null } | null {
    return (
      (this.db
        .prepare(
          "SELECT p.text, p.label FROM pages p JOIN documents d ON d.id = p.doc_id WHERE d.name = ? AND p.page_no = ? ORDER BY d.id DESC LIMIT 1",
        )
        .get(fileName, pageNo) as { text: string; label: string | null } | undefined) ?? null
    );
  }

  hold(runId: number, docId: number, schema: Schema, payload: unknown): void {
    this.db
      .prepare("INSERT OR REPLACE INTO held (run_id, doc_id, schema, payload) VALUES (?, ?, ?, ?)")
      .run(runId, docId, schema.name, JSON.stringify(payload));
  }
  heldOf(runId: number): { docId: number; schema: string; payload: unknown } | null {
    const r = this.db.prepare("SELECT doc_id, schema, payload FROM held WHERE run_id = ?").get(runId) as
      { doc_id: number; schema: string; payload: string } | undefined;
    return r ? { docId: r.doc_id, schema: r.schema, payload: JSON.parse(r.payload) } : null;
  }
  dropHeld(runId: number): void {
    this.db.prepare("DELETE FROM held WHERE run_id = ?").run(runId);
  }
}

/**
 * A BACKUP PUT BACK: its folder copied into a data folder that holds no database yet. It never writes over a store that is
 * there: restoring over live data is how data is lost.
 */
export function restoreBackup(from: string, dataDir: string): { folder: string } {
  const src = resolve(from),
    dest = resolve(dataDir);
  if (!existsSync(join(src, "reader.db"))) throw new Error(`"${src}" holds no backup (no reader.db in it).`);
  if (existsSync(join(dest, "reader.db")))
    throw new Error(
      `"${dest}" already holds a store. A backup is restored into an empty folder, never over a store that is there. Move that folder away first, or restore somewhere else and set READER_DATA to it.`,
    );
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  return { folder: dest };
}
