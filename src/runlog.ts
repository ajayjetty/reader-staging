/**
 * A RUN, WRITTEN DOWN: one read as a dated Markdown record, for the evidence folder (docs/runs). It holds what happened, how
 * long each stage took, what the model said it used, and every flag. It never holds a value read from the file or a line of
 * the file's text: a run log can be shared when the file cannot.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costSaid, type Usage } from "./model/prices";

/** One run as the store gives it (store.runs). */
export type RunRow = Record<string, unknown>;

const secs = (ms: unknown) =>
  typeof ms === "number"
    ? `${(ms / 1000).toFixed(1)} s`
    : Array.isArray(ms)
      ? ms.length
        ? ms.map((x) => `${(Number(x) / 1000).toFixed(1)} s`).join(", ")
        : "none"
      : "not recorded";

/** The run as lines of plain words: for the command, and for the log. Pure. */
export function runDetail(r: RunRow): string[] {
  const t = (r.timings ?? {}) as Record<string, unknown>,
    flags = (r.flags ?? []) as string[],
    fallback = (r.fallback_pages ?? []) as number[];
  const usage = r.usage as Usage | null;
  return [
    `Run ${r.id}: ${r.file}`,
    `Status: ${r.status}${r.failed_why ? ` (${r.failed_why})` : ""}`,
    `Schema: ${r.schema}. Model: ${r.model}.`,
    `Started ${r.started_at}; finished ${r.finished_at ?? "not finished"}.`,
    `Pages: ${r.pages ?? "not recorded"}. Layout fingerprint: ${r.fingerprint ? String(r.fingerprint).slice(0, 12) : "none"}. Parser kept for this layout was ${r.cache_hit ? "used" : "not used"}.`,
    `Rounds: ${r.rounds ?? "not recorded"}. Pages read one at a time: ${fallback.length ? fallback.join(", ") : "none"}.`,
    `Rows: ${r.rows_extracted ?? 0} read, ${r.rows_stored ?? 0} kept${r.stated_rows != null ? `; the document states ${r.stated_rows}` : ""}.`,
    `Time: text ${secs(t.text)}, parser ${secs(t.parser)}, fix rounds ${secs(t.fixRounds)}, page reads ${secs(t.fallback)}, save ${secs(t.save)}, total ${secs(t.total)}.`,
    `Model use: ${usage ? costSaid(usage) : "not recorded"}.`,
    `Flags (${flags.length}):`,
    ...(flags.length ? flags.map((f) => `- ${f}`) : ["- none"]),
  ];
}

/** The run's record written into a folder; the path it was written to. The file's name carries the day, the run and the file read. */
export function writeRunLog(dir: string, r: RunRow, note?: string): string {
  mkdirSync(dir, { recursive: true });
  const day = String(r.started_at ?? new Date().toISOString()).slice(0, 10);
  const safe = String(r.file ?? "file")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .slice(0, 80);
  const path = join(dir, `${day}-run-${r.id}-${safe}.md`);
  const [title, ...rest] = runDetail(r);
  writeFileSync(
    path,
    [
      `# ${title}`,
      "",
      ...(note ? [note, ""] : []),
      ...rest.map((l) => (l.startsWith("- ") || l.startsWith("Flags") ? l : `${l}  `)),
      "",
      "This record holds no value and no text from the file.",
      "",
    ].join("\n"),
  );
  return path;
}
