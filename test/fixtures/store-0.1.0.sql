-- A STORE AS VERSION 0.1.0 MADE IT (commit a7a7534, the first). The table definitions are copied from that commit's
-- src/store.ts, unchanged. The rows are made up. The upgrade test opens this with today's code.
CREATE TABLE documents (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sha256 TEXT NOT NULL UNIQUE, bytes INTEGER NOT NULL, pages INTEGER, stored_as TEXT NOT NULL, added_at TEXT NOT NULL);
CREATE TABLE pages (doc_id INTEGER NOT NULL, page_no INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (doc_id, page_no));
CREATE TABLE parsers (id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL, schema_hash TEXT NOT NULL, program TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, last_used_at TEXT, fixed_at TEXT, UNIQUE (fingerprint, schema_hash));
CREATE TABLE runs (id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, schema TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, cache_hit INTEGER, rounds INTEGER, pages INTEGER,
  fingerprint TEXT, fallback_pages TEXT, flags TEXT, timings TEXT, rows_extracted INTEGER, rows_stored INTEGER, stated_rows INTEGER, failed_why TEXT, message TEXT, started_at TEXT NOT NULL, finished_at TEXT);
CREATE TABLE readings (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, row_key TEXT, doc_id INTEGER NOT NULL, run_id INTEGER NOT NULL, page INTEGER, stated_source TEXT, source_kind TEXT,
  observed_on TEXT NOT NULL, from_fallback INTEGER NOT NULL, dup INTEGER NOT NULL DEFAULT 0, cells TEXT NOT NULL, extras TEXT NOT NULL);
CREATE INDEX readings_key ON readings (schema, row_key);
CREATE TABLE conflicts (id INTEGER PRIMARY KEY, schema TEXT NOT NULL, kind TEXT NOT NULL, row_key TEXT NOT NULL, field TEXT NOT NULL, doc_id INTEGER NOT NULL, detail TEXT NOT NULL);
CREATE TABLE held (run_id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, schema TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE "rows_parts" (_reading_id INTEGER PRIMARY KEY, _key TEXT, _doc_id INTEGER NOT NULL, _file TEXT NOT NULL, _page INTEGER, _source TEXT, _source_kind TEXT, _observed_on TEXT NOT NULL,
  _from_fallback INTEGER NOT NULL, _extras TEXT NOT NULL,
  "sku" TEXT, "sku__unit" TEXT, "sku__basis" TEXT, "sku__raw" TEXT, "sku__page" INTEGER, "sku__file" TEXT,
  "price" REAL, "price__unit" TEXT, "price__basis" TEXT, "price__raw" TEXT, "price__page" INTEGER, "price__file" TEXT);

INSERT INTO documents VALUES (1, 'old-list.csv', 'made-up-hash-of-an-old-file', 31, NULL, 'made-up-hash-of-an-old-file.csv', '2026-11-20T10:00:00.000Z');
INSERT INTO pages VALUES (1, 1, 'code,cost
OLD-1,4.00');
INSERT INTO runs (id, doc_id, schema, model, status, cache_hit, rounds, pages, fallback_pages, flags, timings, rows_extracted, rows_stored, started_at, finished_at)
  VALUES (1, 1, 'parts', 'stand-in (no model)', 'saved', 0, 1, 1, '[]', '["a flag written by the old version"]', '{"total":12}', 1, 1, '2026-11-20T10:00:00.000Z', '2026-11-20T10:00:01.000Z');
INSERT INTO readings VALUES (1, 'parts', 'old-1', 1, 1, 1, NULL, NULL, '2026-11-20', 0, 0,
  '{"sku":{"value":"OLD-1","unit":null,"basis":null,"raw":"OLD-1","page":1},"price":{"value":4,"unit":"usd_per_each","basis":null,"raw":"4.00","page":1}}', '{}');
INSERT INTO "rows_parts" VALUES (1, 'old-1', 1, 'old-list.csv', 1, NULL, NULL, '2026-11-20', 0, '{}',
  'OLD-1', NULL, NULL, 'OLD-1', 1, 'old-list.csv', 4, 'usd_per_each', NULL, '4.00', 1, 'old-list.csv');
