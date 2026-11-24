/**
 * ONE FILE THROUGH THE PIPELINE: its text page by page, extract (with the loop and the per-page fallback), the check against
 * the schema, the save in one transaction, then the checks after the save. A step that fails fails the read with its reason,
 * and nothing of the document's rows is stored. Every stage's time and every flag goes on the run's row.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { extract, NoRoundInTime, planExtract, type Model } from "./extract";
import type { Row } from "./handback";
import { fingerprintOf, headingKeyOf, pagesOf } from "./pages";
import type { Schema } from "./schema";
import { summarizeSheets } from "./sheetSummary";
import type { Conflict, Store } from "./store";
import { fileText } from "./text";
import { pdfRuns } from "./pdfwords";
import { capUsd, costSaid, noUsage, startable, type Usage } from "./model/prices";
import { STANDIN_NAME } from "./model/standin";
import { mapModel, parseMap } from "./mapread";

export type ReadResult = {
  status: "saved" | "review" | "failed";
  /** One plain sentence or two: what happened. */ message: string;
  file: string;
  documentId: number | null;
  runId: number | null;
  /** The rows this file gave, checked (every value {value, unit, basis, raw, page}). Empty when nothing was saved. */ rows: Row[];
  /** How many of them were kept as readings (the same row printed twice in the file counts once). */ stored: number;
  conflicts: Conflict[];
  flags: string[];
  cacheHit: boolean;
  fallbackPages: number[];
  ms: Record<string, number | number[]>;
  /** What the model said it used, and what that is estimated to cost (model/prices.ts). */ usage: Usage;
  cost: string;
};

export type ReadInput = {
  schema: Schema;
  file: string | { name: string; bytes: Buffer };
  /** What kind of source this file is, one of the schema's `sources`; decides which file shows when two of the same day disagree. */ sourceKind?:
    string | null;
  /** Read by the user's own column map, in code, with no model call (mapread.ts). For a sheet, a CSV or a text table. */ map?: unknown;
  signal?: AbortSignal;
  onStep?: (s: string) => void;
};

/** What a page with this little text is taken as: no text layer (a scan). Counted, never read: there is no OCR here. */
const NO_TEXT_BELOW = 20;
/** A file with nothing to read: a PDF whose pages hold almost no text (a scan), or any other file that is empty. A short sheet or CSV is not a scan. */
const nothingToRead = (text: string, pdfPages: number | null): boolean =>
  pdfPages ? text.trim().length < NO_TEXT_BELOW : !text.trim();
/** The pages of a PDF with no text layer. Only a PDF has such pages: a short sheet is a short sheet. */
const scannedPages = (pages: Array<{ pageNo: number; text: string }>, pdfPages: number | null): number[] =>
  pdfPages ? pages.filter((p) => p.text.trim().length < NO_TEXT_BELOW).map((p) => p.pageNo) : [];

export async function readOne(store: Store, given: Model, input: ReadInput): Promise<ReadResult> {
  let model = given;
  const t0 = Date.now();
  const name = typeof input.file === "string" ? basename(input.file) : input.file.name;
  const onStep = input.onStep ?? (() => undefined);
  const signal = input.signal ?? new AbortController().signal;
  const empty = {
    file: name,
    rows: [] as Row[],
    stored: 0,
    conflicts: [] as Conflict[],
    cacheHit: false,
    fallbackPages: [] as number[],
    usage: noUsage(model.name),
    cost: costSaid(noUsage(model.name)),
  };
  let runId: number | null = null,
    docId: number | null = null;
  const fail = (why: string, usage?: Usage): ReadResult => {
    if (runId != null)
      store.patchRun(runId, { status: "failed", failedWhy: why, usage, timings: { total: Date.now() - t0 } }, true);
    return {
      ...empty,
      ...(usage ? { usage, cost: costSaid(usage) } : {}),
      status: "failed",
      message: `${name} was not read: ${why} Nothing of it was stored.`,
      documentId: docId,
      runId,
      flags: [],
      ms: { total: Date.now() - t0 },
    };
  };
  try {
    if (input.sourceKind && input.schema.sources && !input.schema.sources.includes(input.sourceKind))
      return fail(
        `"${input.sourceKind}" is not one of the schema's kinds of source (${input.schema.sources.join(", ")}).`,
      );
    if (input.map != null) model = mapModel(parseMap(input.map, input.schema));
    const noStart = startable(model.name, capUsd());
    if (noStart && model.name !== STANDIN_NAME && input.map == null) return fail(`${noStart}.`);
    const bytes = typeof input.file === "string" ? readFileSync(input.file) : input.file.bytes;
    // The text of each page, stored.
    onStep("Reading the file's text");
    const tText = Date.now();
    const { text, pdfPages, notes: fileNotes } = await fileText(name, bytes);
    if (nothingToRead(text, pdfPages))
      return fail(
        pdfPages
          ? "it has no text layer (a scan), and this tool has no OCR of its own. Run it through an OCR tool first."
          : "it holds no text.",
      );
    const doc = store.addDocument(name, bytes, pdfPages);
    docId = doc.id;
    const pages = pagesOf(text);
    store.storePages(doc.id, pages);
    // A PDF's words with their places, for boxing a value on its page later. A PDF whose places cannot be read is still read.
    let noPlaces = false;
    if (pdfPages) {
      try {
        store.storeRuns(doc.id, await pdfRuns(bytes));
      } catch {
        noPlaces = true;
      }
    }
    const twins = store.sameText(doc.id, text);
    const schemaChanged = store.schemaChanges(input.schema);
    runId = store.startRun(doc.id, input.schema, model.name);
    const scanned = scannedPages(pages, pdfPages);
    const fingerprint = fingerprintOf(pages),
      headingKey = headingKeyOf(pages);
    const textMs = Date.now() - tText;
    store.patchRun(runId, { pages: pages.length, fingerprint });
    // Extract, the loop inside it, then the fallback.
    const got = await extract({
      schema: input.schema,
      model,
      fileName: name,
      bytes,
      pages,
      fingerprint,
      summary: summarizeSheets(name, text),
      noText: scanned,
      signal,
      onStep,
      // A column map is the user's own, given with each read: it is not kept as a layout's parser, and a kept parser is not for it.
      cache:
        input.map != null
          ? { get: () => null, keep: () => undefined }
          : {
              get: (f) => store.cachedParser(f, input.schema, headingKey),
              keep: (f, program, hit) => {
                store.keepParser(f, input.schema, program, hit, headingKey);
              },
            },
    });
    // What the file itself has to say (a hidden sheet, a merge down a column, a formula with no result) comes first.
    const flags = [...(fileNotes ?? []), ...got.flags];
    if (schemaChanged.length)
      flags.unshift(
        ...schemaChanged.map((c) => `the schema ${input.schema.name} has changed since it was last read against: ${c}`),
      );
    if (twins.length)
      flags.unshift(
        `this file has the same text as ${twins.map((t) => `"${t}"`).join(", ")}, already on file (the same report saved again?); both are kept, and each value says which file it is from. To keep one, forget the other`,
      );
    if (noPlaces)
      flags.push("where the words sit on this PDF's pages could not be read; its values have a page but no box");
    if (doc.name !== name)
      flags.unshift(
        `another file named "${name}" is already on file with other contents; this one is kept as "${doc.name}", and its values say so`,
      );
    if (scanned.length)
      flags.unshift(
        `page${scanned.length === 1 ? "" : "s"} ${scanned.join(", ")} had no text layer and ${scanned.length === 1 ? "was" : "were"} not read (there is no OCR here)`,
      );
    const ms = { text: textMs, parser: got.ms.parser, fixRounds: got.ms.fixRounds, fallback: got.ms.fallback };
    const spent = { usage: got.usage, cost: costSaid(got.usage) };
    const base = {
      usage: got.usage,
      cacheHit: got.cacheHit,
      rounds: got.report.rounds.length,
      fallbackPages: got.fallbackPages,
      rowsExtracted: got.rows.length,
      statedRows: got.report.stated_rows,
    };
    if (got.report.no_rows && !got.rows.length) {
      const message = `Finished ${name}: it holds no ${input.schema.name} rows, so nothing was added.`;
      store.patchRun(
        runId,
        { ...base, status: "saved", rowsStored: 0, flags, timings: { ...ms, total: Date.now() - t0 }, message },
        true,
      );
      return {
        ...empty,
        status: "saved",
        message,
        documentId: doc.id,
        runId,
        flags,
        cacheHit: got.cacheHit,
        ...spent,
        ms: { ...ms, total: Date.now() - t0 },
      };
    }
    // HELD FOR REVIEW, NOTHING SAVED: too many pages failed the parser's own check. The checked hand-back is kept, so it can
    // be released later with no model call (release below).
    if (got.needsReview) {
      store.hold(runId, doc.id, input.schema, {
        rows: got.rows,
        fromFallback: got.fromFallback,
        reportDate: got.report.report_date,
        sourceKind: input.sourceKind ?? null,
      });
      const message = `${name} is held for review: ${got.flaggedPages.length} of ${pages.length} pages failed the parser's check, so nothing was saved. Look at run ${runId}; release it to save the ${got.rows.length} rows as they are.`;
      store.patchRun(
        runId,
        { ...base, status: "review", rowsStored: 0, flags, timings: { ...ms, total: Date.now() - t0 }, message },
        true,
      );
      return {
        ...empty,
        status: "review",
        message,
        documentId: doc.id,
        runId,
        rows: got.rows,
        flags,
        cacheHit: got.cacheHit,
        ...spent,
        ms: { ...ms, total: Date.now() - t0 },
      };
    }
    // The save, one transaction.
    onStep(`Saving ${got.rows.length.toLocaleString("en-US")} rows`);
    const tSave = Date.now();
    const saved = store.saveDocument({
      schema: input.schema,
      docId: doc.id,
      runId,
      rows: got.rows,
      fromFallback: got.fromFallback,
      observedOn: got.report.report_date,
      sourceKind: input.sourceKind ?? null,
    });
    const saveMs = Date.now() - tSave;
    // The checks after the save: flags only, they change nothing.
    if (got.report.stated_rows != null && got.report.stated_rows !== got.rows.length)
      flags.push(`the document states ${got.report.stated_rows} rows and ${got.rows.length} were read`);
    if (saved.sameRowTwice)
      flags.push(
        `${saved.sameRowTwice} row${saved.sameRowTwice === 1 ? " was" : "s were"} printed twice with the same values and ${saved.sameRowTwice === 1 ? "is" : "are"} kept once`,
      );
    if (got.report.report_date == null)
      flags.push("the document states no date of its own; the day it was read is used");
    const notStatedKeys = got.rows.filter((r) => input.schema.key.some((k) => r.cells[k]?.value == null)).length;
    if (notStatedKeys)
      flags.push(
        `${notStatedKeys} row${notStatedKeys === 1 ? " has" : "s have"} no ${input.schema.key.join(" + ")} stated and ${notStatedKeys === 1 ? "is" : "are"} kept as ${notStatedKeys === 1 ? "its" : "their"} own row${notStatedKeys === 1 ? "" : "s"}`,
      );
    // A column map that read its file is kept for the layout, so the next file of that layout can be read by it with no model.
    if (input.map != null) store.saveMap(input.schema, pages, input.map);
    const total = Date.now() - t0;
    const within = saved.conflicts.filter((c) => c.kind === "within_file").length,
      across = saved.conflicts.length - within;
    const message = `Finished ${name}: ${got.rows.length} rows read, ${saved.stored} kept; ${store.tableOf(input.schema)} now holds ${saved.tableRows} rows.${doc.seenBefore ? " This file was read before; this read replaces its earlier one." : ""}${
      saved.conflicts.length
        ? ` ${saved.conflicts.length} value${saved.conflicts.length === 1 ? "" : "s"} disagree${saved.conflicts.length === 1 ? "s" : ""} with another reading (${within} inside this file, ${across} against other files); both are kept.`
        : ""
    }${got.cacheHit ? " The parser kept for this layout was used." : ""}`;
    store.patchRun(
      runId,
      { ...base, status: "saved", rowsStored: saved.stored, flags, timings: { ...ms, save: saveMs, total }, message },
      true,
    );
    return {
      status: "saved",
      message,
      file: name,
      documentId: doc.id,
      runId,
      rows: got.rows,
      stored: saved.stored,
      conflicts: saved.conflicts,
      flags,
      cacheHit: got.cacheHit,
      fallbackPages: got.fallbackPages,
      ...spent,
      ms: { ...ms, save: saveMs, total },
    };
  } catch (e) {
    // What the model used up to the failure stays on the run: a failed read may still have cost money.
    const used = (e as { usage?: Usage })?.usage;
    if (e instanceof NoRoundInTime && runId != null) {
      const message = `${name} is held for review: ${e.message}. Read it again.`;
      store.patchRun(
        runId,
        {
          status: "review",
          rowsStored: 0,
          failedWhy: e.message,
          usage: used,
          flags: [e.message],
          timings: { total: Date.now() - t0 },
          message,
        },
        true,
      );
      return {
        ...empty,
        status: "review",
        ...(used ? { usage: used, cost: costSaid(used) } : {}),
        message,
        documentId: docId,
        runId,
        flags: [e.message],
        ms: { total: Date.now() - t0 },
      };
    }
    const why = (e as Error)?.message ?? String(e);
    return fail(/[.!?]$/.test(why) ? why : `${why}.`, used);
  }
}

export type ReadPlan = {
  file: string;
  /** The vendor's count of the instruction and the text beside the file; null when not asked for. */ inputTokens:
    number | null;
  pages: number;
  noTextPages: number[];
  fingerprint: string;
  parserKept: boolean;
  model: string;
  instruction: string;
  /** What would be uploaded to the model's sandbox: each file's name and size in bytes. */ uploads: Array<{
    name: string;
    bytes: number;
  }>;
};

/** WHAT A READ WOULD SEND, WITH NO CALL MADE AND NOTHING STORED: for looking before spending. */
export async function planRead(
  store: Store,
  model: Model,
  input: ReadInput,
  opts: { count?: boolean } = {},
): Promise<ReadPlan> {
  const name = typeof input.file === "string" ? basename(input.file) : input.file.name;
  const bytes = typeof input.file === "string" ? readFileSync(input.file) : input.file.bytes;
  const { text, pdfPages } = await fileText(name, bytes);
  if (nothingToRead(text, pdfPages))
    throw new Error(
      pdfPages ? `${name} has no text layer (a scan), and this tool has no OCR of its own.` : `${name} holds no text.`,
    );
  const pages = pagesOf(text),
    fingerprint = fingerprintOf(pages);
  const plan = planExtract({
    schema: input.schema,
    fileName: name,
    bytes,
    pages,
    fingerprint,
    summary: summarizeSheets(name, text),
    cache: { get: (f) => store.cachedParser(f, input.schema, headingKeyOf(pages)) },
  });
  if (opts.count && !model.count) throw new Error("Counting a request's tokens needs the real model: set a key.");
  const inputTokens =
    opts.count && model.count
      ? await model.count({ instruction: plan.instruction, texts: plan.extra.map((f) => f.text) })
      : null;
  return {
    file: name,
    inputTokens,
    pages: pages.length,
    noTextPages: scannedPages(pages, pdfPages),
    fingerprint,
    parserKept: !!plan.hit,
    model: model.name,
    instruction: plan.instruction,
    uploads: [
      { name: plan.sandboxName, bytes: bytes.length },
      ...plan.extra.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.text) })),
    ],
  };
}

/** A read held for review, saved as it is from its kept hand-back, with no model call. */
export function release(store: Store, schema: Schema, runId: number): { stored: number; conflicts: Conflict[] } {
  const held = store.heldOf(runId);
  if (!held) throw new Error(`Run ${runId} holds nothing for review.`);
  if (held.schema !== schema.name)
    throw new Error(`Run ${runId} was read against the schema "${held.schema}", not "${schema.name}".`);
  const p = held.payload as {
    rows: Row[];
    fromFallback: boolean[];
    reportDate: string | null;
    sourceKind: string | null;
  };
  const saved = store.saveDocument({
    schema,
    docId: held.docId,
    runId,
    rows: p.rows,
    fromFallback: p.fromFallback,
    observedOn: p.reportDate,
    sourceKind: p.sourceKind,
  });
  store.patchRun(
    runId,
    { status: "saved", rowsStored: saved.stored, message: `Released from review: ${saved.stored} rows now showing.` },
    true,
  );
  store.dropHeld(runId);
  return { stored: saved.stored, conflicts: saved.conflicts };
}
