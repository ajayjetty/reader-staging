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
      key: { schema: schema.name, file: basename(file), refused: !!c.refused, rows: c.rows ?? [] },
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
  opts: { /** Read each case by its own column map, with no model. */ byMap?: boolean } = {},
): Promise<Scorecard> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    // Each case is read under its own name (many golden files are called "document"), so no case is taken for a second file of another's name.
    const r = await reader.read({
      file: { name: `${c.id}-${basename(c.file)}`, bytes: readFileSync(c.file) },
      schema: c.schema,
      sourceKind: c.source,
      ...(opts.byMap ? { map: c.map } : {}),
    });
    const saved = r.status === "saved" || r.status === "review";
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
      score: c.key.refused && !saved ? null : score(c.schema, c.key, saved ? rows : []),
      refusal: c.key.refused ? (saved ? "missed" : "expected") : null,
    };
    results.push(res);
    onCase?.(res);
  }
  const sum = (f: (s: Score) => number) => results.reduce((n, r) => n + (r.score ? f(r.score) : 0), 0);
  return {
    model: opts.byMap ? "column map (no model)" : reader.model,
    cases: results,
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
    `| | |`,
    `|---|---|`,
    `| Values checked | ${checked} |`,
    `| Right | ${t.right} |`,
    `| Kept raw (words printed where no typed value fits, kept as printed) | ${t.keptRaw} |`,
    `| Wrong | ${t.wrong} |`,
    `| Missed | ${t.missed} |`,
    `| **Invented** | **${t.invented}** |`,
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
      `| ${c.id} | ${c.refusal === "expected" ? "refused, as it should be" : c.refusal === "missed" ? "READ, should be refused" : c.status} | ${c.cacheHit ? "yes" : "no"} | ${c.fallbackPages.join(", ") || "none"} | ${c.flags} | ${c.score && c.score.misses.length ? c.score.misses.map(miss).join("; ") : c.status === "failed" && c.refusal !== "expected" ? c.said : "nothing"} |`,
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
