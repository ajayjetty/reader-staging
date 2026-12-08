/**
 * The data cleaner's real-data proof (METRICS.md, Proof 1): checks the files `reader clean` wrote against the source,
 * without the cleaner's own row numbers or types in memory. Reads the source with the same file reader the CLI uses
 * (cells as text), the written .clean.csv and .changes.csv, and the CLI's printed summary.
 *
 * Usage: tsx eval/cleaner-proof/check.ts <source> <out folder> <cli stdout file> <proof folder>
 * Writes <proof folder>/summary.json and <proof folder>/hand-sample.csv (the lines for the hand read, check 4).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { tableOfFile } from "../../src/cleanFile";
import { rowsOf } from "../../src/rowCells";

const [source, outDir, stdoutFile, proofDir] = process.argv.slice(2);
const MAX_EXAMPLES = 25;

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(xs: T[], r: () => number): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}
function realIso(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

async function main() {
  const t0 = Date.now();
  const src = (await tableOfFile(source)).rows;
  const base = join(outDir, basename(source).replace(/\.[^.]+$/, ""));
  const out = rowsOf(readFileSync(`${base}.clean.csv`, "utf8"), ",");
  const chRows = rowsOf(readFileSync(`${base}.changes.csv`, "utf8"), ",").slice(1);
  const stdout = readFileSync(stdoutFile, "utf8");

  const headingRow = Number(/headings on row (\d+)/.exec(stdout)?.[1]);
  const types = new Map<string, string>();
  for (const m of stdout.matchAll(/^ {2}(?!note: )(.+): (number|date|text|empty)(?:, in (.+))?$/gm)) types.set(m[1], m[2]);

  type Ch = { row: number; column: string; before: string; after: string; why: string; used: boolean };
  const changes: Ch[] = chRows.map((r) => ({
    row: Number(r[0]),
    column: r[1] ?? "",
    before: r[2] ?? "",
    after: r[3] ?? "",
    why: r[4] ?? "",
    used: false,
  }));
  const byCell = new Map<string, Ch[]>();
  for (const c of changes) {
    const k = `${c.row}\u001f${c.column}`;
    (byCell.get(k) ?? byCell.set(k, []).get(k)!).push(c);
  }
  const ex: Record<string, unknown[]> = { check1: [], check2: [], check3: [] };
  const push = (k: string, v: unknown) => ex[k].length < MAX_EXAMPLES && ex[k].push(v);
  let c1 = 0,
    c2 = 0,
    c3 = 0;

  /** Undo the CSV writer's text guard? No: a leading quote the writer adds is a difference like any other. */
  const cellOK = (row: number, col: string, s: string, o: string, mark: boolean): boolean => {
    const chain = byCell.get(`${row}\u001f${col}`) ?? [];
    let ok: boolean;
    if (!chain.length) ok = s === o;
    else {
      // The report writes text in the CSV writer's encoding: a leading = + - or @ gets an apostrophe (Fix 2, declared first).
      const enc = (x: string) => (/^[=+\-@]/.test(x) ? `'${x}` : x);
      ok = (chain[0].before === s || chain[0].before === enc(s)) && chain[chain.length - 1].after === o;
      for (let i = 1; i < chain.length; i++) ok &&= chain[i].before === chain[i - 1].after;
    }
    if (ok && mark) for (const c of chain) c.used = true;
    return ok;
  };

  // Header: the printed name, less an allowed unit suffix.
  const header = out[0] ?? [];
  const names = header.map((n) => n.replace(/ \((\$|%)\)$/, ""));
  const srcHead = src[headingRow - 1] ?? [];
  for (let j = 0; j < names.length; j++)
    if (!cellOK(headingRow, names[j], srcHead[j] ?? "", names[j], true)) {
      c1++;
      push("check1", { row: headingRow, column: names[j], source: srcHead[j] ?? "", output: header[j] });
    }

  // Body: source rows matched to output rows in order.
  let k = 1,
    kept = 0,
    dropped = 0;
  const droppedRows: number[] = [];
  for (let i = headingRow; i < src.length; i++) {
    const row = i + 1;
    const s = src[i] ?? [];
    const o = out[k];
    const match = o != null && names.every((n, j) => cellOK(row, n, s[j] ?? "", o[j] ?? "", false));
    if (match) {
      names.forEach((n, j) => cellOK(row, n, s[j] ?? "", o[j] ?? "", true));
      kept++;
      k++;
      continue;
    }
    dropped++;
    droppedRows.push(row);
    // Dropped: lines on its cells are allowed (a row of marks), but the row must be empty after trimming spaces.
    for (const n of names) for (const c of byCell.get(`${row}\u001f${n}`) ?? []) c.used = true;
    if (s.some((x) => x.trim())) {
      c2++;
      push("check2", {
        row,
        source: s.slice(0, names.length),
        nextOutput: o?.slice(0, names.length) ?? null,
        firstDifference: o
          ? names
              .map((n, j) => ({ column: n, source: s[j] ?? "", output: o[j] ?? "", lines: byCell.get(`${row}\u001f${n}`) ?? [] }))
              .find((d) => !cellOK(row, d.column, d.source, d.output, false))
          : null,
      });
    }
  }
  if (k !== out.length) {
    c1 += out.length - k;
    push("check1", { outputRowsNotMatchedToSource: out.length - k });
  }
  const unused = changes.filter((c) => !c.used);
  c1 += unused.length;
  for (const c of unused.slice(0, 10)) push("check1", { lineWithNoDifference: c });

  // Check 3: types hold.
  names.forEach((n, j) => {
    const t = types.get(n);
    if (t !== "number" && t !== "date") return;
    for (let r = 1; r < out.length; r++) {
      const v = out[r][j] ?? "";
      if (!v) continue;
      const good = t === "number" ? Number.isFinite(Number(v)) && String(Number(v)) === v : realIso(v);
      if (!good) {
        c3++;
        push("check3", { outputRow: r, column: n, type: t, value: v });
      }
    }
  });

  // Check 5: the baseline, on every non-empty source row below the heading.
  const body = src.slice(headingRow).filter((r) => r.some((x) => x.trim()));
  const baseTyped = names.map((_, j) => {
    const vals = body.map((r) => r[j] ?? "").filter((x) => x !== "");
    return vals.length > 0 && vals.every((v) => /^-?\d+(\.\d+)?$/.test(v) || realIso(v));
  });
  const cleanTyped = names.map((n) => types.get(n) === "number" || types.get(n) === "date");
  const demoted = names.filter((n, j) => baseTyped[j] && !cleanTyped[j]);

  // Check 4: the hand sample.
  const r = rng(13);
  const kinds = new Map<string, Ch[]>();
  for (const c of changes) (kinds.get(c.why) ?? kinds.set(c.why, []).get(c.why)!).push(c);
  const pools = [...kinds.values()].map((xs) => shuffle(xs, r));
  const sample: Ch[] = [];
  for (let round = 0; sample.length < 60 && pools.some((p) => p.length > round); round++)
    for (const p of pools) if (p[round] && sample.length < 60) sample.push(p[round]);
  const letters = changes.filter((c) => /\p{L}/u.test(c.before));
  const letterSample = letters.length > 200 ? shuffle(letters, r).slice(0, 200) : letters;
  mkdirSync(proofDir, { recursive: true });
  const q = (x: string | number) => (/[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  writeFileSync(
    join(proofDir, "hand-sample.csv"),
    ["set,row,column,before,after,why", ...sample.map((c) => ["kinds", c.row, c.column, c.before, c.after, c.why].map(q).join(",")),
      ...letterSample.map((c) => ["letters", c.row, c.column, c.before, c.after, c.why].map(q).join(","))].join("\n") + "\n",
  );

  const byWhy = Object.fromEntries([...kinds].map(([w, xs]) => [w, xs.length]).sort((a, b) => +b[1] - +a[1]));
  const summary = {
    source,
    headingRow,
    sourceRows: src.length,
    outputRows: out.length - 1,
    columns: names.length,
    keptRows: kept,
    droppedRows: dropped,
    droppedRowNumbersFirst: droppedRows.slice(0, 25),
    changeLines: changes.length,
    changeLinesByWhy: byWhy,
    check1Mismatches: c1,
    check2Exceptions: c2,
    check3Exceptions: c3,
    baselineTypedColumns: baseTyped.filter(Boolean).length,
    cleanerTypedColumns: cleanTyped.filter(Boolean).length,
    baselineColumnsLeftAsText: demoted,
    handSample: { kinds: sample.length, lettersInBefore: letters.length, lettersSampled: letterSample.length },
    columnTypes: Object.fromEntries(names.map((n) => [n, types.get(n) ?? "?"])),
    examples: ex,
    checkSeconds: (Date.now() - t0) / 1000,
  };
  writeFileSync(join(proofDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify({ ...summary, examples: undefined, columnTypes: undefined }, null, 2));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
