/**
 * READER, AS A LIBRARY.
 *
 *   import { openReader, loadSchema } from "./src/index.ts";   // from a checkout; run with tsx
 *   const reader = await openReader();                       // .reader/ on local disk; the model from .env, or the stand-in
 *   const result = await reader.read({ file: "prices.pdf", schema: loadSchema("price_list") });
 *   const rows = reader.rows(loadSchema("price_list"));      // the table: one row per key, typed, with unit, basis, raw, page
 *   reader.close();
 */
import type { Model } from "./extract";
import { pickModel } from "./env";
import { keepOffline } from "./offline";
import { settings } from "./settings";
import { toCsv, toJson } from "./export";
import { planRead, readOne, release, type ReadInput, type ReadPlan, type ReadResult } from "./read";
import type { Schema } from "./schema";
import {
  diffOf,
  gapsOf,
  seriesCsv,
  seriesOf,
  type Diff,
  type Expect,
  type Gaps,
  type SeriesOptions,
  type SeriesRow,
} from "./series";
import { Store, type Conflict } from "./store";

export type Reader = {
  /** The model that reads: its name ("stand-in (no model)" with no key). */ model: string;
  /** One file read against a schema and saved. Never throws for a file it cannot read: the result says why. */ read: (
    input: ReadInput,
  ) => Promise<ReadResult>;
  /** What a read would send to the model, with no call made and nothing stored. */ plan: (
    input: ReadInput,
    opts?: { count?: boolean },
  ) => Promise<ReadPlan>;
  /** The schema's table: one row per key, the reading that shows. */ rows: (
    schema: Schema,
  ) => Array<Record<string, unknown>>;
  /** Where two readings of one row disagree, and which shows. */ conflicts: (schema: Schema) => Conflict[];
  /** For a value read from a PDF: the box round its printed words on its page, with the page's size and words. Null when there is none to give. */ box: (
    schema: Schema,
    readingId: number,
    field: string,
  ) => ReturnType<Store["boxFor"]>;
  /** A person corrects a value; it shows over every file from then on. Returns the correction's number. Throws when the value does not fit its field. */ correct: Store["correct"];
  /** A person confirms the value that shows. */ confirm: Store["confirm"];
  /** A person settles a disagreement by choosing which file's value shows. */ settle: Store["settle"];
  /** Every undisputed value of one file confirmed in one go; the rest are returned for a person to look at. */ confirmFile: Store["confirmFile"];
  /** A note left on a value. */ comment: Store["comment"];
  /** The notes left on values. */ comments: Store["comments"];
  /** A correction or confirmation taken back; who took it back is kept on it. */ undo: (
    schema: Schema,
    id: number,
    by?: { who?: string; request?: string },
  ) => void;
  /** Every correction and confirmation, newest first. */ corrections: Store["corrections"];
  /** Repeated reports as one table over time: one row per key per date, as the files stated it. */ series: (
    schema: Schema,
    opts?: SeriesOptions,
  ) => SeriesRow[];
  /** The series as CSV, wide (a column per field) or long (a line per field). */ seriesCsv: (
    schema: Schema,
    shape?: "wide" | "long",
    opts?: SeriesOptions,
  ) => string;
  /** Where the series has holes: reported, never filled. Say how often a file is expected and a date with no file is reported too. */ gaps: (
    schema: Schema,
    expect?: Expect,
  ) => Gaps;
  /** What changed between two dates (the last two when none are given). */ diff: (
    schema: Schema,
    from?: string,
    to?: string,
  ) => Diff;
  /** A file forgotten: marked, its readings no longer count, and `unforget` brings it back. With `{ erase: true }`: its bytes, pages and readings are deleted for good. */ forget: Store["forget"];
  /** A forgotten file brought back. */ unforget: Store["unforget"];
  /** Every file on file. */ documents: Store["documents"];
  /** A whole copy of the store, its files and its maps, into a folder. */ backup: Store["backup"];
  /** Every reading of one row, newest first. With `superseded`, the readings a later read of the same file replaced, too. */
  history: (schema: Schema, rowKey: string, opts?: { superseded?: boolean }) => Array<Record<string, unknown>>;
  export: (schema: Schema, format: "csv" | "json", opts?: { plain?: boolean }) => string;
  /** Every read so far, newest first: its status, flags and timings. */ runs: (
    limit?: number,
    id?: number,
  ) => Array<Record<string, unknown>>;
  /** A read held for review, saved as it is, with no model call. */ release: (
    schema: Schema,
    runId: number,
  ) => { stored: number; conflicts: Conflict[] };
  store: Store;
  close: () => void;
};

export async function openReader(opts: { dataDir?: string; model?: Model } = {}): Promise<Reader> {
  const model = opts.model ?? (await pickModel());
  if (settings.offline()) keepOffline();
  const store = new Store(opts.dataDir);
  // One read at a time: the store is one file, and a laptop is not a server farm.
  let last: Promise<unknown> = Promise.resolve();
  return {
    model: model.name,
    read: (input) => {
      const next = last.then(() => readOne(store, model, input));
      last = next.catch(() => undefined);
      return next;
    },
    plan: (input, opts) => planRead(store, model, input, opts),
    rows: (schema) => store.rows(schema),
    conflicts: (schema) => store.conflicts(schema),
    box: (schema, readingId, field) => store.boxFor(schema, readingId, field),
    correct: (schema, key, field, given, by) => store.correct(schema, key, field, given, by),
    confirm: (schema, key, field, by) => store.confirm(schema, key, field, by),
    settle: (schema, key, field, pick, by) => store.settle(schema, key, field, pick, by),
    confirmFile: (schema, file, by) => store.confirmFile(schema, file, by),
    comment: (schema, key, field, said, who) => store.comment(schema, key, field, said, who),
    comments: (schema, key, field) => store.comments(schema, key, field),
    undo: (schema, id, by) => store.undoCorrection(schema, id, by),
    corrections: (schema) => store.corrections(schema),
    series: (schema, o) => seriesOf(store, schema, o),
    seriesCsv: (schema, shape, o) => seriesCsv(schema, seriesOf(store, schema, o), shape),
    gaps: (schema, expect) => gapsOf(store, schema, expect),
    diff: (schema, from, to) => diffOf(store, schema, from, to),
    forget: (file, opts) => store.forget(file, opts),
    unforget: (file, by) => store.unforget(file, by),
    documents: () => store.documents(),
    backup: (to) => store.backup(to),
    history: (schema, key, opts) => store.history(schema, key, opts),
    export: (schema, format, o) =>
      format === "csv" ? toCsv(schema, store.rows(schema), o?.plain) : toJson(schema, store.rows(schema)),
    runs: (limit, id) => store.runs(limit, id),
    release: (schema, runId) => release(store, schema, runId),
    store,
    close: () => store.close(),
  };
}

export { loadSchema, parseSchema, starterSchemas, type Schema, type Field } from "./schema";
export { type ReadInput, type ReadPlan, type ReadResult } from "./read";
export { estimateUsd, costSaid, PRICES, PRICES_AS_OF, type Usage } from "./model/prices";
export { type Cell, type Row, NOT_STATED } from "./handback";
export { type Conflict, restoreBackup } from "./store";
export { type Model, type SandboxCall, type PageCall } from "./extract";
export { standInModel } from "./model/standin";
export { watch, watchOnce, type WatchOptions, type WatchResult } from "./watch";
export { parseMap, readByMap, type ColumnMap } from "./mapread";
export { convertUnit, UNIT_TABLE } from "./units";
export { expectedDates, type Expect } from "./series";
export { type Diff, type Gaps, type SeriesOptions, type SeriesRow, type Change } from "./series";
export { boxOf, pdfRuns, type Box, type PageRuns, type Run } from "./pdfwords";
