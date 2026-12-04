/**
 * THE EVAL: a golden set of documents with answer keys, read and scored (score.ts), and a scorecard written down.
 *
 * A golden case is a folder holding `case.json`:
 *   { "id": "...", "schema": "<starter name or path>", "file": "<path, relative to the folder>", "source": "<kind, optional>",
 *     "layout": "<a name shared by documents of one template>", "refused": false, "rows": [ ...the answer key's rows... ] }
 * Every document in the set is made up. See docs/EVAL.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { Reader } from "./index";
import { loadSchema, type Schema } from "./schema";
import { addUsage, costSaid, estimateUsd, noUsage, type Usage } from "./model/prices";
import { score, type AnswerKey, type Miss, type Score } from "./score";

export type GoldenCase = {
  id: string;
  dir: string;
  schema: Schema;
  file: string;
  source: string | null;
  layout: string;
  key: AnswerKey;
  /** The column map a user would write for this document, when it is a sheet, a CSV or a text table. */ map:
    unknown | null;
};
export type CaseResult = {
  id: string;
  layout: string;
  schema: string;
  file: string;
  status: string;
  said: string;
  cacheHit: boolean;
  fallbackPages: number[];
  flags: number;
  score: Score | null;
  /** What the model said it used for this case; none for a stand-in or a map. */ usage?: Usage;
  /** How many times it was read, when more than once, and what each earlier attempt said. */ attempts?: number;
  earlier?: string[];
  /** A refusal that was expected, or a read of a file that should have been refused. */ refusal:
    "expected" | "missed" | null;
};
export type Scorecard = {
  model: string;
  cases: CaseResult[];
  totals: {
    cases: number;
    read: number;
    failed: number;
    right: number;
    keptRaw: number;
    wrong: number;
    missed: number;
    invented: number;
    refusalsExpected: number;
    refusalsMissed: number;
  };
  /** Units checked, over the cases whose key states them. */ units?: {
    right: number;
    wrong: number;
    invented: number;
  };
  /** Rows matched by all but one key field, and the totals when rows are matched by the whole key only. */ paired?: {
    rows: number;
    strict: { right: number; keptRaw: number; wrong: number; missed: number; invented: number };
  };
  /** Cases not read because the total spend reached the limit given. */ skipped?: string[];
};

/** The golden cases under a folder, in order of their ids. A folder with no case.json is not a case. */
export function loadGolden(root: string): GoldenCase[] {
  const out: GoldenCase[] = [];
  for (const name of readdirSync(root).sort()) {
    const path = join(root, name, "case.json");
    if (!existsSync(path)) continue;
    const c = JSON.parse(readFileSync(path, "utf8")) as {
      id?: string;
      schema: string;
      file: string;
      source?: string | null;
      layout?: string;
      refused?: boolean;
      rows?: AnswerKey["rows"];
      units?: AnswerKey["units"];
      map?: unknown;
    };
    const dir = dirname(path),
      file = resolve(dir, c.file);
    if (!existsSync(file)) throw new Error(`The golden case ${name} names a file that is not there: ${c.file}.`);
    const schema = loadSchema(/^[a-z][a-z0-9_]*$/.test(c.schema) ? c.schema : resolve(dir, c.schema));
    out.push({
      id: c.id ?? name,
      dir,
      schema,
      file,
      source: c.source ?? null,
      layout: c.layout ?? name,
      key: {
        schema: schema.name,
        file: basename(file),
        refused: !!c.refused,
        rows: c.rows ?? [],
        ...(c.units ? { units: c.units } : {}),
      },
      map: c.map ?? null,
    });
  }
  return out;
}

/** Every case read, in order, and scored. The reader's store should be an empty one, so that one case's rows do not meet another's. */
export async function runEval(
  reader: Reader,
  cases: GoldenCase[],
  onCase?: (r: CaseResult) => void,
  opts: {
    /** Read each case by its own column map, with no model. */ byMap?: boolean;
    /** Stop before the next case once the estimated spend reaches this many US dollars. */ mostUsd?: number;
    /** Read again, up to this many more times, each case that failed or was held for review (not one that should be refused). */ retryFailed?: number;
    /** The pause before each such pass, so that a passing fault at the vendor can clear. */ retryWaitMs?: number;
  } = {},
): Promise<Scorecard> {
  const results: CaseResult[] = [];
  const skipped: string[] = [];
  let spentUsd = 0;
  const readCase = async (c: GoldenCase): Promise<CaseResult> => {
    // Each case is read under its own name (many golden files are called "document"), so no case is taken for a second file of another's name.
    const r = await reader.read({
      file: { name: `${c.id}-${basename(c.file)}`, bytes: readFileSync(c.file) },
      schema: c.schema,
      sourceKind: c.source,
      ...(opts.byMap ? { map: c.map } : {}),
    });
    const saved = r.status === "saved" || r.status === "review";
    // By a column map the unit is the user's word, not the document's: it is not checked against the page.
    const key = opts.byMap ? { ...c.key, units: undefined } : c.key;
    const rows = r.status === "saved" && r.runId != null ? reader.store.readingsOfRun(r.runId) : r.rows;
    const res: CaseResult = {
      id: c.id,
      layout: c.layout,
      schema: c.schema.name,
      file: basename(c.file),
      status: r.status,
      said: r.message,
      cacheHit: r.cacheHit,
      fallbackPages: r.fallbackPages,
      flags: r.flags.length,
      // A file that should be refused and was read anyway is scored against an empty key: everything it stored is invented.
      score: c.key.refused && !saved ? null : score(c.schema, key, saved ? rows : []),
      refusal: c.key.refused ? (saved ? "missed" : "expected") : null,
      ...(r.usage.calls ? { usage: r.usage } : {}),
    };
    spentUsd += r.usage.calls ? (estimateUsd(r.usage) ?? 0) : 0;
    return res;
  };
  for (const c of cases) {
    if (opts.mostUsd != null && spentUsd >= opts.mostUsd) {
      skipped.push(c.id);
      continue;
    }
    const res = await readCase(c);
    results.push(res);
    onCase?.(res);
  }
  // A READ THAT FAILED IS READ AGAIN, NOT DROPPED: a call given up as stuck, a lost connection, a parser call with no round
  // in time. Each pass waits first. Every attempt is counted on the card, and the answer of each is kept in the recordings.
  for (let pass = 1; pass <= (opts.retryFailed ?? 0); pass++) {
    const again = results.filter((r) => (r.status === "failed" && r.refusal !== "expected") || r.status === "review");
    if (!again.length) break;
    if (opts.retryWaitMs) await new Promise((ok) => setTimeout(ok, opts.retryWaitMs));
    for (const before of again) {
      if (opts.mostUsd != null && spentUsd >= opts.mostUsd) break;
      const c = cases.find((x) => x.id === before.id)!;
      const res = await readCase(c);
      const merged: CaseResult = {
        ...res,
        attempts: (before.attempts ?? 1) + 1,
        earlier: [...(before.earlier ?? []), before.said],
        usage: before.usage && res.usage ? addUsage(before.usage, res.usage) : (res.usage ?? before.usage),
      };
      results[results.findIndex((x) => x === before)] = merged;
      onCase?.(merged);
    }
  }
  const sum = (f: (s: Score) => number) => results.reduce((n, r) => n + (r.score ? f(r.score) : 0), 0);
  return {
    model: opts.byMap ? "column map (no model)" : reader.model,
    cases: results,
    ...(results.some((r) => r.score?.rowsPaired.length)
      ? {
          paired: {
            rows: sum((s) => s.rowsPaired.length),
            strict: {
              right: sum((s) => s.strict.right),
              keptRaw: sum((s) => s.strict.keptRaw),
              wrong: sum((s) => s.strict.wrong),
              missed: sum((s) => s.strict.missed),
              invented: sum((s) => s.strict.invented),
            },
          },
        }
      : {}),
    ...(skipped.length ? { skipped } : {}),
    ...(results.some((r) => r.score?.units)
      ? {
          units: {
            right: sum((s) => s.units?.right ?? 0),
            wrong: sum((s) => s.units?.wrong ?? 0),
            invented: sum((s) => s.units?.invented ?? 0),
          },
        }
      : {}),
    totals: {
      cases: results.length,
      read: results.filter((r) => r.status === "saved").length,
      failed: results.filter((r) => r.status === "failed" && r.refusal !== "expected").length,
      right: sum((s) => s.right),
      keptRaw: sum((s) => s.keptRaw),
      wrong: sum((s) => s.wrong),
      missed: sum((s) => s.missed),
      invented: sum((s) => s.invented),
      refusalsExpected: results.filter((r) => r.refusal === "expected").length,
      refusalsMissed: results.filter((r) => r.refusal === "missed").length,
    },
  };
}

const miss = (m: Miss) => `${m.outcome}: ${m.row} ${m.field}`;
const missesOf = (s: Score) => [
  ...s.misses.map(miss),
  ...(s.units?.misses ?? []).map((m) => `${m.outcome} unit: ${m.row} ${m.field}`),
];

/** What the model used over the whole card, when a model was called; nothing for a stand-in or a map, so their cards stay as they were. Pure. */
function modelUse(card: Scorecard): string[] {
  const used = card.cases.flatMap((c) => (c.usage ? [c.usage] : []));
  const lines: string[] = [];
  if (used.length) {
    const total = used.reduce((a, u) => addUsage(a, u), noUsage(used[0].model));
    lines.push(
      `${card.model.startsWith("replay") ? "**Recorded use (no call was made for this card):**" : "**Model use, all cases:**"} ${costSaid(total)}.`,
      "",
    );
  }
  if (card.skipped?.length)
    lines.push(
      `**Not read: ${card.skipped.length} case${card.skipped.length === 1 ? "" : "s"}**, because the spending limit for the run was reached: ${card.skipped.join(", ")}.`,
      "",
    );
  return lines;
}

/** The scorecard as Markdown. It carries no date and no timing (those are on each run), so the same reads give the same file. Pure. */
export function scorecardMarkdown(card: Scorecard): string {
  const t = card.totals,
    checked = t.right + t.keptRaw + t.wrong + t.missed + t.invented;
  const lines = [
    `# Scorecard`,
    "",
    `Model: ${card.model}. ${t.cases} documents, every one made up. How the score works: docs/EVAL.md.`,
    "",
    ...(card.model.startsWith("column map")
      ? [
          "**No model read these.** Each document was read by code alone, from the column map a user would write for it (the map is in each case's `case.json`). Only sheets, CSVs and text tables are here: a column map cannot read a PDF. The maps were written by the generator from each document's own description, so this is the best case: a map a person writes by hand can be less exact.",
          "",
        ]
      : []),
    ...(card.model.startsWith("stand-in")
      ? [
          "**This card proves that the eval runs, and nothing more.** The stand-in is code that knows these files. Its score says nothing about how well a model reads.",
          "",
        ]
      : []),
    ...modelUse(card),
    ...(card.cases.some((c) => (c.attempts ?? 1) > 1)
      ? [
          `**Read more than once:** ${card.cases
            .filter((c) => (c.attempts ?? 1) > 1)
            .map((c) => `${c.id} (${c.attempts} times, ${c.status} at the last)`)
            .join(", ")}. A failed attempt's cost is in the model use above.`,
          "",
        ]
      : []),
    ...(card.paired
      ? [
          `**${card.paired.rows} rows** were matched to the key by everything but one key field, which is counted wrong. Matched by the whole key only, the same reads count: right ${card.paired.strict.right}, kept raw ${card.paired.strict.keptRaw}, wrong ${card.paired.strict.wrong}, missed ${card.paired.strict.missed}, invented ${card.paired.strict.invented}.`,
          "",
        ]
      : []),
    ...(card.model.startsWith("replay")
      ? [
          "**Already seen.** The answers were recorded in an earlier run, and the code and the schemas were changed after looking at them. This is not a fresh score and must not be quoted as one.",
          "",
        ]
      : []),
    `| | |`,
    `|---|---|`,
    `| Values checked | ${checked} |`,
    `| Right | ${t.right} |`,
    `| Kept raw (words printed where no typed value fits, kept as printed) | ${t.keptRaw} |`,
    `| Wrong | ${t.wrong} |`,
    `| Missed | ${t.missed} |`,
    `| **Invented** | **${t.invented}** |`,
    ...(card.units
      ? [
          `| Units checked (counted apart) | ${card.units.right + card.units.wrong + card.units.invented} |`,
          `| Wrong units | ${card.units.wrong} |`,
          `| **Invented units** | **${card.units.invented}** |`,
        ]
      : []),
    `| Documents read | ${t.read} of ${t.cases} |`,
    `| Documents that failed and should not have | ${t.failed} |`,
    `| Refused, as they should be | ${t.refusalsExpected} |`,
    `| Read, though they should have been refused | ${t.refusalsMissed} |`,
    "",
    "## By layout",
    "",
    "| Layout | Documents | Right | Kept raw | Wrong | Missed | Invented |",
    "|---|---|---|---|---|---|---|",
  ];
  const layouts = new Map<string, CaseResult[]>();
  for (const c of card.cases) layouts.set(c.layout, [...(layouts.get(c.layout) ?? []), c]);
  for (const [name, cs] of layouts) {
    const n = (f: (s: Score) => number) => cs.reduce((x, c) => x + (c.score ? f(c.score) : 0), 0);
    lines.push(
      `| ${name} | ${cs.length} | ${n((s) => s.right)} | ${n((s) => s.keptRaw)} | ${n((s) => s.wrong)} | ${n((s) => s.missed)} | ${n((s) => s.invented)} |`,
    );
  }
  lines.push(
    "",
    "## By document",
    "",
    "| Document | Status | Kept parser used | Pages read alone | Flags | Not right |",
    "|---|---|---|---|---|---|",
  );
  for (const c of card.cases)
    lines.push(
      `| ${c.id} | ${c.refusal === "expected" ? "refused, as it should be" : c.refusal === "missed" ? "READ, should be refused" : c.status} | ${c.cacheHit ? "yes" : "no"} | ${c.fallbackPages.join(", ") || "none"} | ${c.flags} | ${c.score && missesOf(c.score).length ? missesOf(c.score).join("; ") : c.status === "failed" && c.refusal !== "expected" ? c.said : "nothing"} |`,
    );
  return lines.join("\n") + "\n";
}

/** The scorecard written as Markdown and as JSON. */
export function writeScorecard(dir: string, name: string, card: Scorecard): string[] {
  mkdirSync(dir, { recursive: true });
  const md = join(dir, `${name}.md`),
    js = join(dir, `${name}.json`);
  writeFileSync(md, scorecardMarkdown(card));
  writeFileSync(js, JSON.stringify(card, null, 1) + "\n");
  return [md, js];
}
