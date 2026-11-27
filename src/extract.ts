/**
 * EXTRACT, with the accuracy loop inside it.
 *  1. The parser cache is looked up by the layout fingerprint (pages.ts) and the schema: a parser kept is put in the sandbox.
 *  2. ONE CALL in the model's code sandbox: it samples the pages, writes (or runs the kept) parser, and runs the loop of the
 *     prompt (prompt.ts); it hands back rows.jsonl, report.json and parser.py.
 *  3. Every line is checked against the schema (handback.ts).
 *  4. THE PER-PAGE FALLBACK for the pages still failing (flagged by the model, or a page with zero rows on the best round),
 *     one call per page; its rows replace the parser's on that page, each marked as from the fallback. ONLY WHEN A FEW PAGES
 *     ARE FLAGGED: more than FALLBACK_PAGES_MOST pages, or more than FALLBACK_SHARE_MOST of the document, and no page is read
 *     one at a time: the read is held for review and nothing is saved.
 *  5. The parser is kept by its fingerprint, or put right when a kept one was fixed.
 * THE LOOP'S CAP IN CODE: the model writes its best-so-far files after every round; the call is ended as soon as a report.json
 * it wrote holds 1 + FIX_ROUNDS_MOST rounds, or FIX_MINUTES_MOST minutes after the first report.json came back, and the newest
 * file of each name is the hand-back (roundsCap).
 */
import {
  checkHandBack,
  PARSER_FILE,
  readReport,
  REPORT_FILE,
  ROWS_FILE,
  rowsOfLines,
  type HandBack,
  type Round,
  type Row,
} from "./handback";
import { textOfPages, type Page } from "./pages";
import { extractionPrompt, FIX_ROUNDS_MOST, fixMinutesMost, pagePrompt } from "./prompt";
import type { Schema } from "./schema";
import { addUsage, capUsd, estimateUsd, noUsage, overCap, type Usage } from "./model/prices";

/** What the sandbox call hands back: the files it left in its output folder. */
export type SandboxFile = { name: string; text: string };
/** Which limit of the loop's cap ended the call, and the rounds the newest report.json held. */
export type CapHit = { by: "rounds" | "minutes" | "no-round"; rounds: number };

/** NO ROUND CAME BACK IN TIME: the call was ended with nothing to keep. The read saves nothing and is marked for review. */
export class NoRoundInTime extends Error {
  constructor(readonly minutes: number) {
    super(`no round came back in ${minutes} minutes; the parser call was ended and nothing was saved`);
    this.name = "NoRoundInTime";
  }
}
class ExtractionFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionFailed";
  }
}

/** THE MODEL'S PART, behind two calls, so a stand-in can take its place (model/standin.ts) and the rest runs whole. */
export type SandboxCall = (a: {
  instruction: string;
  file: { name: string; sandboxName: string; bytes: Buffer };
  extra: Array<{ name: string; text: string }>;
  /** For a stand-in only; the real call reads the instruction. */ schema: Schema;
  pages: Page[];
  signal: AbortSignal;
  onStep: (s: string) => void;
}) => Promise<{
  files: SandboxFile[];
  callMs: number;
  capped?: CapHit;
  /** What the model said it used; none from a stand-in. */ usage?: Partial<Usage>;
  /** What the read should be told about the call itself (a copy that could not be deleted). Each becomes a flag. */
  notes?: string[];
}>;
export type PageCall = (a: {
  instruction: string;
  schema: Schema;
  fileName: string;
  pageNo: number;
  text: string;
  signal: AbortSignal;
  /** What is left of the read's spending cap, in US dollars; none when no cap is set. */ budgetUsd?: number | null;
}) => Promise<string | { text: string; usage?: Partial<Usage> }>;
export type Model = {
  name: string;
  sandbox: SandboxCall;
  page: PageCall;
  /** What the first step is called, when it is not the model writing a parser (a column map). */ firstStep?: string;
  /** The vendor's own count of a request's tokens, where it has one. */ count?: (a: {
    instruction: string;
    texts: string[];
  }) => Promise<number>;
};

/** The files the cap keeps: the three the loop writes after every round. */
const ROUND_FILES = [ROWS_FILE, REPORT_FILE, PARSER_FILE];

/**
 * THE LOOP'S CAP, WATCHED IN THE STREAM. Each code run's result names the files that run left in $OUTPUT_DIR. For each new id
 * its name is looked up; a report.json is downloaded (small) and its rounds read. The call is ended AT THE LIMIT: as soon as a
 * report holds 1 + roundsMost rounds, or minutesMs after the first report.json holding round 1 came back (our clock only).
 * And when no report.json has come back minutesMs after the call started, the call is ended with nothing kept (no-round).
 * `handBack` gives the newest file of each name, written before the end.
 */
export function roundsCap(a: {
  name: (id: string) => Promise<string>;
  download: (id: string) => Promise<SandboxFile>;
  abort: (why: Error) => void;
  log: (line: string) => void;
  roundsMost: number;
  minutesMs: number;
}) {
  const seen = new Set<string>();
  const newest = new Map<string, { id: string; seq: number; file?: SandboxFile }>();
  const pending: Promise<void>[] = [];
  let seq = 0,
    rounds = 0,
    hit: CapHit | null = null;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const end = (by: CapHit["by"]) => {
    if (hit) return;
    hit = { by, rounds };
    a.log(`the cap ended the parser call (${by}); rounds so far ${rounds}`);
    a.abort(new Error(`the loop's cap (${by}) ended the call after ${rounds} round${rounds === 1 ? "" : "s"}`));
  };
  const first = setTimeout(() => {
    if (!rounds) end("no-round");
  }, a.minutesMs);
  first.unref?.();
  const take = async (id: string, at: number) => {
    const name = await a.name(id);
    if (!ROUND_FILES.includes(name)) return;
    const had = newest.get(name);
    if (had && had.seq > at) return;
    const file = name === REPORT_FILE ? await a.download(id) : undefined;
    newest.set(name, { id, seq: at, ...(file ? { file } : {}) });
    if (!file) return;
    const n = readReport(file.text, []).rounds.length;
    rounds = Math.max(rounds, n);
    if (n >= 1 && !clock && !hit) {
      clock = setTimeout(() => end("minutes"), a.minutesMs);
      clock.unref?.();
    }
    if (n >= 1 + a.roundsMost) end("rounds");
  };
  return {
    /** The ids of the files a code run left, from its result block as the stream gave it. */
    onResult(ids: string[]) {
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const at = ++seq;
        pending.push(
          take(id, at).catch((e: unknown) =>
            a.log(`a file the call wrote (${id}) could not be looked at: ${(e as Error)?.message ?? e}`),
          ),
        );
      }
    },
    get hit(): CapHit | null {
      return hit;
    },
    async handBack(): Promise<SandboxFile[]> {
      await Promise.all(pending);
      const out: SandboxFile[] = [];
      for (const name of ROUND_FILES) {
        const f = newest.get(name);
        if (f) out.push(f.file ?? (await a.download(f.id)));
      }
      return out;
    },
    stop() {
      clearTimeout(first);
      if (clock) clearTimeout(clock);
    },
  };
}

/** THE PAGE READ'S SANITY LIMIT: flagged pages above either of these, and none is read one at a time. */
const FALLBACK_PAGES_MOST = 10;
const FALLBACK_SHARE_MOST = 0.2;
/**
 * Whether the flagged pages are too many to read one at a time. A short document (five pages or fewer) is never held by the
 * share alone: one odd page of two is half the document and still only one page to read. Pure.
 */
export const tooManyFlagged = (flagged: number, pages: number): boolean =>
  flagged > FALLBACK_PAGES_MOST || (pages > 5 && flagged > FALLBACK_SHARE_MOST * pages);

/**
 * THE BEST ROUND, BY THE PROMPT'S OWN RULE: the fewest failures; of rounds with the same count, the earliest. A round that
 * gives no failures count is not ranked over one that gives a count. Pure.
 */
export function bestRound(rounds: Round[]): Round | undefined {
  let best: Round | undefined;
  for (const r of [...rounds].sort((x, y) => x.round - y.round))
    if (!best || (r.failures != null && (best.failures == null || r.failures < best.failures))) best = r;
  return best;
}

/** A page's lines from the fallback, each made the stored shape as the parser's are; the page's own number on every line. Pure. */
export function pageRowsOf(
  schema: Schema,
  pageNo: number,
  text: string,
  flags: string[],
): { rows: Row[] } | { why: string } {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("{"));
  if (!lines.length) return { why: `page ${pageNo}: the page read gave no lines` };
  const said: unknown[] = [];
  for (const l of lines) {
    try {
      said.push(JSON.parse(l));
    } catch {
      return { why: `page ${pageNo}: a line of the page read is not whole JSON` };
    }
  }
  const real = lines.filter((_, i) => !(said[i] as { no_rows?: unknown })?.no_rows);
  return { rows: rowsOfLines(schema, `the page read of page ${pageNo}`, real.join("\n"), flags, pageNo).rows };
}

export type Extracted = HandBack & {
  /** The pages read one at a time. */ fallbackPages: number[];
  /** The pages the check left failing; when they are too many (tooManyFlagged), none is read and the read is for review. */ flaggedPages: number[];
  needsReview: boolean;
  /** Each row's origin: from the page read or the parser, by its place in `rows`. */ fromFallback: boolean[];
  program: string | null;
  cacheHit: boolean;
  ms: { parser: number; fixRounds: number[]; fallback: number; call: number };
  /** What the model said it used over every call of this read. */ usage: Usage;
};

export type ParserCache = {
  get: (fingerprint: string) => { id: number; program: string } | null;
  keep: (fingerprint: string, program: string, hit: { id: number; program: string } | null) => void;
};

const fileNamed = (files: SandboxFile[], name: string) => files.filter((f) => f.name === name).pop();
/** A file's name as it is sent to the sandbox: letters, digits, space, dot, dash, underscore, parentheses; the extension kept. Pure. */
function safeFileName(name: string): string {
  const ext = /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1] ?? "";
  const base = ext ? name.slice(0, -(ext.length + 1)) : name;
  const safe =
    base
      .replace(/[^A-Za-z0-9 ._()-]/g, "-")
      .replace(/^[\s.]+|\s+$/g, "")
      .slice(0, 200) || "file";
  return ext ? `${safe}.${ext}` : safe;
}

/** What a read would send, worked out with no call made: the instruction, the files that would go to the sandbox, and whether a parser is kept. */
export function planExtract(a: {
  schema: Schema;
  fileName: string;
  bytes: Buffer;
  pages: Page[];
  fingerprint: string | null;
  cache: Pick<ParserCache, "get">;
  summary?: string | null;
}) {
  const hit = a.fingerprint ? a.cache.get(a.fingerprint) : null;
  const sandboxName = safeFileName(a.fileName),
    textName = `${sandboxName}.txt`,
    cachedName = `cached_${PARSER_FILE}`;
  const instruction = extractionPrompt({
    schema: a.schema,
    fileName: a.fileName,
    sandboxName,
    textName,
    pages: a.pages.length,
    cached: hit ? cachedName : null,
    summary: a.summary,
  });
  const extra = [
    { name: textName, text: textOfPages(a.pages) },
    ...(hit ? [{ name: cachedName, text: hit.program }] : []),
  ];
  return { hit, sandboxName, instruction, extra };
}

/** One document extracted, to its fallback. Throws ExtractionFailed only when the call handed back nothing to save. */
export async function extract(a: {
  schema: Schema;
  model: Model;
  fileName: string;
  bytes: Buffer;
  pages: Page[];
  fingerprint: string | null;
  cache: ParserCache;
  summary?: string | null;
  /** Pages with no text layer: there is nothing on them to read one at a time. */ noText?: number[];
  signal: AbortSignal;
  onStep: (s: string) => void;
}): Promise<Extracted> {
  const { hit, sandboxName, instruction, extra } = planExtract(a);
  a.onStep(a.model.firstStep ?? (hit ? "Running the parser kept for this layout" : "Writing a parser for this layout"));
  const got = await a.model.sandbox({
    instruction,
    file: { name: a.fileName, sandboxName, bytes: a.bytes },
    schema: a.schema,
    pages: a.pages,
    signal: a.signal,
    onStep: a.onStep,
    extra,
  });
  let usage = got.usage ? addUsage(noUsage(a.model.name), got.usage) : noUsage(a.model.name);
  if (got.capped?.by === "no-round") throw Object.assign(new NoRoundInTime(fixMinutesMost()), { usage });
  const textOf = (n: string) => fileNamed(got.files, n)?.text ?? null;
  const back = checkHandBack(a.schema, { rows: textOf(ROWS_FILE), report: textOf(REPORT_FILE) });
  const flags = [...back.flags, ...(got.notes ?? [])];
  if (got.capped)
    flags.push(
      `the parser call was ended by the loop's cap (${got.capped.by === "rounds" ? `1 + ${FIX_ROUNDS_MOST} rounds` : `${fixMinutesMost()} minutes after round 1`}) after ${got.capped.rounds} round${got.capped.rounds === 1 ? "" : "s"}; the newest files it wrote are the hand-back`,
    );
  if (textOf(ROWS_FILE) == null && !back.report.no_rows)
    throw Object.assign(
      new ExtractionFailed(
        `the extraction call handed back no ${ROWS_FILE}${got.files.length ? ` (it left ${got.files.map((f) => f.name).join(", ")})` : ""}`,
      ),
      { usage },
    );
  const program = textOf(PARSER_FILE);
  if (program == null) flags.push(`${PARSER_FILE} was not handed back; no parser is kept for this layout`);
  // Each round's time from the program's own clock (differences only): the fix rounds; the parser's writing is the rest of the call.
  const rounds = [...back.report.rounds].sort((x, y) => x.round - y.round);
  const fixRounds = rounds
    .slice(1)
    .flatMap((r, i) =>
      r.ended_at != null && rounds[i].ended_at != null
        ? [Math.max(0, Math.round((r.ended_at - rounds[i].ended_at!) * 1000))]
        : [],
    );
  const parserMs = Math.max(0, got.callMs - fixRounds.reduce((s, x) => s + x, 0));
  // The best round's zero-row pages: the output handed back is the best round's, so its pages are the ones still failing.
  const best = bestRound(rounds);
  const flaggedPages = Array.from(new Set([...back.report.flagged_pages, ...(best?.pages_with_zero_rows ?? [])]))
    .filter((p) => p >= 1 && p <= a.pages.length)
    .sort((x, y) => x - y);
  const needsReview = tooManyFlagged(flaggedPages.length, a.pages.length);
  if (needsReview)
    flags.push(
      `${flaggedPages.length} of ${a.pages.length} pages were flagged by the parser's check; none was read one at a time (more than ${FALLBACK_PAGES_MOST} pages or ${Math.round(FALLBACK_SHARE_MOST * 100)}% of the document): held for review, nothing saved`,
    );
  const fallbackPages = needsReview ? [] : flaggedPages.filter((p) => !(a.noText ?? []).includes(p));
  let rows = back.rows;
  let fromFallback = rows.map(() => false);
  const tF = Date.now();
  if (fallbackPages.length) {
    a.onStep(`Reading ${fallbackPages.length} page${fallbackPages.length === 1 ? "" : "s"} one at a time`);
    for (const pageNo of fallbackPages) {
      // THE SPENDING CAP: once the read's estimate has reached it, no further call is made; the parser's rows of the pages left are kept.
      if (overCap(usage, capUsd())) {
        flags.push(
          `the spending cap of $${capUsd()} for one read was reached (about $${estimateUsd(usage)} so far); page ${pageNo} was not read one at a time and the parser's rows of it are kept`,
        );
        continue;
      }
      const pg = a.pages[pageNo - 1];
      let lines: ReturnType<typeof pageRowsOf>;
      try {
        const out = await a.model.page({
          schema: a.schema,
          fileName: a.fileName,
          pageNo,
          text: pg.text,
          signal: a.signal,
          budgetUsd: capUsd() == null ? null : capUsd()! - (estimateUsd(usage) ?? 0),
          instruction: pagePrompt({ schema: a.schema, fileName: a.fileName, pageNo, text: pg.text }),
        });
        if (typeof out !== "string") usage = addUsage(usage, out.usage ?? {});
        lines = pageRowsOf(a.schema, pageNo, typeof out === "string" ? out : out.text, flags);
      } catch (e) {
        // A page call that failed after it was paid for still counts toward the cap.
        const cost = (e as { usage?: Partial<Usage> })?.usage;
        if (cost) usage = addUsage(usage, cost);
        lines = { why: `page ${pageNo}: the page read failed (${(e as Error)?.message ?? e})` };
      }
      // A page the page read could not read keeps the parser's rows of that page, flagged: never a reason to refuse the file.
      if ("why" in lines) {
        flags.push(`${lines.why}; the parser's rows of page ${pageNo} are kept`);
        continue;
      }
      const keep = rows.map((r) => r.page !== pageNo);
      fromFallback = [...fromFallback.filter((_, i) => keep[i]), ...lines.rows.map(() => true)];
      rows = [...rows.filter((_, i) => keep[i]), ...lines.rows];
    }
  }
  const fallbackMs = fallbackPages.length ? Date.now() - tF : 0;
  // A read held for review does not keep its parser: its check was failing.
  if (a.fingerprint && program != null && !needsReview) a.cache.keep(a.fingerprint, program, hit);
  return {
    rows,
    report: back.report,
    refused: back.refused,
    flags,
    fallbackPages,
    flaggedPages,
    needsReview,
    fromFallback,
    program,
    cacheHit: !!hit,
    usage,
    ms: { parser: parserMs, fixRounds, fallback: fallbackMs, call: got.callMs },
  };
}
