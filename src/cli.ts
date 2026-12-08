/** READER, AS A COMMAND. `reader help` lists what it does. */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./env";
import { valueFromText } from "./handback";
import { openReader, type Reader } from "./index";
import { replayModel } from "./model/recorded";
import { standInModel } from "./model/standin";
import { costSaid, type Usage } from "./model/prices";
import { DEFAULT_DATA, settings } from "./settings";
import { guardRuns } from "./stopGuard";
import type { ReadResult } from "./read";
import { runDetail, writeRunLog } from "./runlog";
import { score, scoreSaid, type AnswerKey } from "./score";
import { loadSchema, starterSchemas, type Schema } from "./schema";

const HELP = `reader: messy files into typed rows

  reader demo                                   read the four example files with no key, and show what came out
  reader read <file...> --schema <name|path>    read files against a schema and save their rows
         [--source <kind>]                      what kind of source the files are (one of the schema's "sources")
         [--map <map.json>]                     read a sheet, CSV or text table by your own column map: no model, no key, no cost
         [--dry-run] [--show-instruction]       show what would be sent to the model; no call is made, nothing is stored
         [--dry-run --count]                    also measure its tokens with the vendor's free counting call (needs a key)
         [--log <folder>]                       write a dated record of each read (no values, no text of the file)
  reader watch <folder> --schema <s> [--map <map.json>] [--source <kind>] [--once]
                                                read files as they arrive in a folder; read ones go to done/, others to failed/ with why
  reader rows --schema <s>                      the rows now showing
  reader export --schema <s> --format csv|json  the rows out [--plain: values only] [--out <file>]
  reader series --schema <s> [--shape wide|long] [--every-reading] [--format csv|json] [--out <file>]
                                                repeated reports as one table over time: one row per key per date
  reader gaps --schema <s> [--every month|quarter|week|day]
                                                where that series has holes (reported, never filled); with --every, dates with no file too
  reader diff --schema <s> [--from <date>] [--to <date>]
                                                what changed between two dates (the last two unless said)
  reader conflicts --schema <s>                 where two readings of one row disagree, and which shows
  reader history --schema <s> --key <key>       every reading of one row
  reader correct --schema <s> --key <key> --field <f> --value <v> [--unit <u>] [--who <name>] [--why "<reason>"]
                                                correct a value yourself; it shows over every file from then on ("--value none" for no value)
  reader confirm --schema <s> --key <key> --field <f> [--who <name>]
                                                mark the value that shows as checked by you
  reader settle --schema <s> --key <key> --field <f> --file <file> [--source <name>] [--who <name>] [--why "<reason>"]
                                                settle a disagreement: choose which file's value shows
  reader confirm --schema <s> --file <file> [--who <name>]
                                                confirm every undisputed value of one file; the rest are listed for you to look at
  reader comment --schema <s> --key <key> --field <f> --say "<words>" [--who <name>]
                                                leave a note on a value for whoever looks next (reader comments lists them)
  reader corrections --schema <s> [--format csv] [--out <file>]
                                                everything a person corrected, confirmed or settled, the undone ones too
  reader undo <number> --schema <s> [--who <name>]
                                                take a correction back
  reader files                                  every file on file
  reader queue add <file...> --schema <s> [--source <kind>] [--map <map.json>]
  reader queue run [--again] | list             read queued files one at a time; a stop loses nothing. --again reads interrupted ones
  reader parsers list                           the programs the model wrote, one per layout, kept for the next file of it
  reader parsers show <n> [--approved] [--out <file>]
                                                one of them, to read; --approved gives the words that were signed off
  reader parsers approve <n> [--who <name>]     sign one off as it is now (a record: an unapproved one is still used)
  reader parsers forget <n> | unforget <n>      set one aside, or use it again; the next file of its layout gets a new one
  reader clean <sheet or CSV> [--sheet <name>] [--out <folder>] [--heading-row <n>]
                                                clean typed columns, with a report of every change (no model)
  reader contract-check [--schema contract_terms] [--usual <usual.json>]
                                                terms of the contracts read that differ from the usual: your rules, else the other contracts
  reader collections --as-of <YYYY-MM-DD> [--schema invoices_due] [--from <name>] [--out drafts]
                                                overdue invoices and a reminder DRAFT per customer; nothing is ever sent
  reader unforget <file name>                   bring a forgotten file back, with its readings
  reader forget <file name> [--older-than <date>] [--erase] --yes
                                                set a file and its readings aside, undoably; --erase deletes them for good (or every file added before a date); cannot be undone
  reader backup <folder>                        a whole copy of the data (the database, the original files, the saved maps) into a folder
  reader restore <backup folder>                put a backup back, into a data folder that holds no store yet
  reader runs [--detail <run>]                  every read so far; one run's stages, times, model use and flags
  reader compare <run> <key.json> --schema <s>  score one read against an answer key: right, kept raw, wrong, missed, invented
  reader release <run> --schema <s>             save a read held for review, as it is
  reader eval [--golden eval/golden] [--out eval/scorecards] [--name <n>] [--only <id prefix>] [--by-map] [--most-usd <n>]
                                                [--retry-failed <n>]: read failed or held cases again, after a minute
                                                read the golden set from nothing and write a scorecard
  reader doctor                                 check the setup and the key before a first real read (reads no file, uses no tokens)
  reader schemas                                the starter schemas
  reader serve [--port 4380]                    the web screen, on this machine only

  Data is kept in ./.reader (set READER_DATA to move it). Your key goes in ./.env (see .env.example).
  With no key, the stand-in model reads the example files only.`;

function args(argv: string[]) {
  const flags: Record<string, string> = {},
    rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      flags[k] = v;
    } else rest.push(argv[i]);
  }
  return { flags, rest };
}

const cell = (v: unknown, w: number) => {
  const s = v == null ? "" : String(v);
  return (s.length > w ? `${s.slice(0, w - 1)}…` : s).padEnd(w);
};

/** One run's time and what the model said it used, for the list of runs: its size, its time and its estimated cost. */
function runCost(r: Record<string, unknown>): string {
  const ms = Number((r.timings as Record<string, unknown> | undefined)?.total);
  const took = Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : "time not recorded";
  return `${took}; ${r.usage ? costSaid(r.usage as Usage) : "model use not recorded"}`;
}

function printRows(schema: Schema, rows: Array<Record<string, unknown>>): void {
  const shown = schema.fields.slice(0, 8);
  const w = (n: string) => Math.min(30, Math.max(n.length, ...rows.map((r) => valueSaid(r, n).length)));
  const widths = shown.map((f) => w(f.name));
  console.log(shown.map((f, i) => cell(f.name, widths[i])).join("  "));
  for (const r of rows) console.log(shown.map((f, i) => cell(valueSaid(r, f.name), widths[i])).join("  "));
  // A terminal is narrow, so only the first fields are printed, and that is said: nothing is left out without a word.
  if (schema.fields.length > shown.length)
    console.log(
      `(${schema.fields.length - shown.length} more field${schema.fields.length - shown.length === 1 ? "" : "s"} not shown here: ${schema.fields
        .slice(shown.length)
        .map((f) => f.name)
        .join(", ")}. reader export --schema ${schema.name} --format csv gives every field.)`,
    );
}
/** A value with its unit; a value not stated says what the file printed instead, in brackets. */
function valueSaid(r: Record<string, unknown>, name: string): string {
  const v = r[name],
    unit = r[`${name}__unit`],
    raw = r[`${name}__raw`];
  if (v == null) return raw && raw !== "Not stated" ? `[${raw}]` : "not stated";
  return `${v}${unit ? ` ${unit}` : ""}`;
}

function printResult(r: ReadResult): void {
  console.log(`\n${r.status === "saved" ? "✓" : r.status === "review" ? "!" : "✗"} ${r.message}`);
  if (r.usage.calls) console.log(`    model use: ${r.cost}`);
  for (const f of r.flags) console.log(`    flag: ${f}`);
  for (const c of r.conflicts.slice(0, MOST_SHOWN))
    console.log(
      `    differs: ${c.rowKey} ${c.field}: ${c.shown.value}${c.shown.unit ? ` ${c.shown.unit}` : ""} (${c.shown.source ?? c.shown.file}, shown) against ${c.other.value}${c.other.unit ? ` ${c.other.unit}` : ""} (${c.other.source ?? c.other.file}); ${c.why}`,
    );
  if (r.conflicts.length > MOST_SHOWN)
    console.log(`    and ${r.conflicts.length - MOST_SHOWN} more (reader conflicts --schema <s>)`);
}
/** How many disagreements a read prints before it says "and N more". */
const MOST_SHOWN = 5;
/** One id for this run of the command: every change it makes carries it. */
const REQUEST = `cli-${randomUUID()}`;

async function demo(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const files = join(here, "..", "examples", "files");
  const dataDir = resolve(settings.dataDir() ?? ".reader-demo");
  // The demo starts from nothing each time: its own folder, and only that folder, is emptied.
  if (basename(dataDir) === ".reader-demo" && existsSync(dataDir)) rmSync(dataDir, { recursive: true, force: true });
  // The demo is read by the stand-in, key or no key, unless READER_MODE asks for another reader.
  const reader = await openReader({ dataDir, ...(settings.mode() ? {} : { model: standInModel() }) });
  const schema = loadSchema("price_list");
  console.log(
    `Reader demo. Model: ${reader.model}. Schema: price_list (key: ${schema.key.join(", ")}). Data: ${dataDir}\nEvery company, item and figure in the example files is made up.`,
  );
  const plan: Array<[string, string]> = [
    ["1-price-list-brindlewick.pdf", "supplier_price_list"],
    ["2-stock-export-quorrin.xlsx", "supplier_sheet"],
    ["3-price-survey.pdf", "survey"],
    ["4-price-list-brindlewick-november.pdf", "supplier_price_list"],
  ];
  for (const [f, kind] of plan)
    printResult(
      await reader.read({
        file: join(files, f),
        schema,
        sourceKind: kind,
        onStep: (s) => console.log(`  · ${f}: ${s}`),
      }),
    );
  const rows = reader.rows(schema);
  console.log(
    `\nTHE TABLE (${rows.length} rows, one per sku; a value in [brackets] is what the file printed where no typed value could be stored):\n`,
  );
  printRows(schema, rows);
  mkdirSync("out", { recursive: true });
  writeFileSync("out/price_list.csv", reader.export(schema, "csv"));
  writeFileSync("out/price_list.json", reader.export(schema, "json"));
  console.log(
    `\n${reader.conflicts(schema).length} disagreements are on record (reader conflicts --schema price_list). Wrote out/price_list.csv and out/price_list.json.\nThe same rows are in the SQLite table rows_price_list in ${join(dataDir, "reader.db")}.`,
  );
  reader.close();
}

/** The reader open in this process, for the stop guard. */
let reader: Reader | null = null;
let finished = false;

/** A command that shows rows says so when nothing has been read into this store, instead of printing nothing. */
function emptyStore(r: Reader): void {
  if (!r.documents().length)
    console.error(`No file has been read into ${r.store.dir} yet (set READER_DATA to use another).`);
}

async function main(): Promise<void> {
  loadEnv();
  const [cmd, ...more] = process.argv.slice(2);
  const { flags, rest } = args(more);
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
    console.log(HELP);
    return;
  }
  if (cmd === "demo") return demo();
  if (cmd === "eval") {
    const { loadGolden, runEval, writeScorecard } = await import("./eval");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    // A store of its own, empty, in a temporary folder: the eval never touches your data.
    const reader = await openReader({ dataDir: mkdtempSync(join(tmpdir(), "reader-eval-")) });
    const all = loadGolden(resolve(flags.golden ?? "eval/golden"));
    // The stand-in knows the example files only, so with it the eval reads those and says so.
    const byMap = flags["by-map"] === "true";
    const only = flags.only ?? (byMap ? "" : reader.model.startsWith("stand-in") ? "ex-" : "");
    const replay = settings.mode() === "replay" ? replayModel(resolve(settings.recordings())) : null;
    // Played back, only what was recorded can be scored; a file that should be refused needs no recording.
    const cases = all.filter(
      (c) =>
        c.id.startsWith(only) &&
        (!byMap || c.map != null) &&
        (!replay || c.key.refused || replay.has(c.schema, readFileSync(c.file))),
    );
    if (replay)
      console.log(
        `Not recorded, so not scored: ${
          all
            .filter((c) => !cases.some((x) => x === c))
            .map((c) => c.id)
            .join(", ") || "none"
        }.`,
      );
    if (cases.length < all.length)
      console.log(
        `${all.length - cases.length} of the ${all.length} golden documents are left out (${byMap ? "read by column map: only sheets, CSVs and text tables have one" : `only "${only}"${flags.only ? "" : ": the stand-in model cannot read the others; they wait for a real model"}`}).`,
      );
    console.log(
      `Reading ${cases.length} golden documents with ${byMap ? "their column maps, no model" : reader.model}.`,
    );
    const card = await runEval(
      reader,
      cases,
      (r) =>
        console.log(
          `  ${r.id}: ${r.refusal === "expected" ? "refused, as it should be" : r.status}${r.score ? `; right ${r.score.right + r.score.keptRaw}, wrong ${r.score.wrong}, missed ${r.score.missed}, invented ${r.score.invented}` : ""}`,
        ),
      {
        byMap,
        ...(flags["most-usd"] ? { mostUsd: Number(flags["most-usd"]) } : {}),
        ...(flags["retry-failed"] ? { retryFailed: Number(flags["retry-failed"]), retryWaitMs: 60_000 } : {}),
      },
    );
    reader.close();
    const t = card.totals;
    console.log(
      `Right ${t.right}, kept raw ${t.keptRaw}, wrong ${t.wrong}, missed ${t.missed}, invented ${t.invented}. ${t.failed} failed that should not have.`,
    );
    console.log(
      `Wrote ${writeScorecard(resolve(flags.out ?? "eval/scorecards"), flags.name ?? (byMap ? "column-map" : reader.model.startsWith("stand-in") ? "stand-in" : reader.model), card).join(" and ")}`,
    );
    if (t.wrong + t.missed + t.invented + t.failed + t.refusalsMissed) process.exitCode = 1;
    return;
  }
  if (cmd === "doctor") {
    const { doctor } = await import("./doctor");
    const checks = await doctor();
    for (const c of checks)
      console.log(`${c.ok === true ? "ok  " : c.ok === false ? "FAIL" : "note"} ${c.name}: ${c.said}`);
    if (checks.some((c) => c.ok === false)) process.exitCode = 1;
    return;
  }
  if (cmd === "schemas") {
    for (const n of starterSchemas()) {
      const s = loadSchema(n);
      console.log(`${n}: ${s.description ?? ""} (${s.fields.length} fields, key ${s.key.join(" + ")})`);
    }
    return;
  }
  if (cmd === "serve") {
    const { serve } = await import("./web/server");
    await serve(flags.port ? Number(flags.port) : 4380);
    return;
  }
  const need = () => {
    if (!flags.schema)
      throw new Error("Say which schema: --schema <name or path>. `reader schemas` lists the starters.");
    return loadSchema(flags.schema);
  };
  try {
    if (cmd === "backup") {
      if (!rest[0]) throw new Error("Say where to: reader backup <folder>.");
      reader = await openReader();
      const b = reader.backup(rest[0]);
      console.log(
        `Backed up to ${b.folder}: the database and ${b.files} file${b.files === 1 ? "" : "s"}. It is not encrypted; keep it as safe as the data.`,
      );
      return;
    }
    if (cmd === "restore") {
      if (!rest[0]) throw new Error("Say which backup: reader restore <backup folder>.");
      const { restoreBackup } = await import("./store");
      const r = restoreBackup(rest[0], settings.dataDir() ?? DEFAULT_DATA);
      console.log(`Restored into ${r.folder}.`);
      return;
    }
    if (cmd === "queue") {
      const { runQueue } = await import("./queue");
      reader = await openReader();
      const [what, ...files] = rest;
      if (what === "add") {
        if (!flags.schema || !files.length)
          throw new Error("Say what to queue: reader queue add <file...> --schema <s>.");
        loadSchema(flags.schema);
        let added = 0;
        for (const f of files) {
          if (!existsSync(f)) throw new Error(`There is no file ${f}. Nothing after it was queued.`);
          if (
            reader.store.enqueue({
              path: resolve(f),
              schema: existsSync(flags.schema) ? resolve(flags.schema) : flags.schema,
              source: flags.source ?? null,
              map: flags.map ? resolve(flags.map) : null,
            })
          )
            added++;
        }
        console.log(`${added} queued${added < files.length ? `, ${files.length - added} already in the queue` : ""}.`);
        return;
      }
      if (what === "run") {
        const r = await runQueue(reader, {
          again: flags.again === "true",
          onItem: (i, said, ok) => console.log(`${ok ? "✓" : "✗"} ${basename(i.path)}: ${said}`),
        });
        console.log(
          `${r.done} done, ${r.failed} failed, ${r.waiting} waiting, ${r.interrupted} interrupted${r.interrupted ? " (reader queue run --again reads those again; a model read costs again)" : ""}.`,
        );
        if (r.failed || r.interrupted) process.exitCode = 1;
        return;
      }
      if (what && what !== "list") throw new Error(`"queue ${what}" is not a command: add, run or list.`);
      reader.store.settleDeadQueue();
      const all = reader.store.listQueue();
      for (const i of all) console.log(`#${i.id} ${i.state} ${i.path} [${i.schema}]${i.said ? `: ${i.said}` : ""}`);
      if (!all.length) console.log("The queue is empty.");
      return;
    }
    if (cmd === "collections") {
      const { disputedKeys, drafts, overdueOn } = await import("./collections");
      if (!flags["as-of"] || !/^\d{4}-\d{2}-\d{2}$/.test(flags["as-of"]))
        throw new Error(
          "Say the day to count from: reader collections --as-of YYYY-MM-DD [--from <your name>] [--out <folder>].",
        );
      reader = await openReader();
      const schema = loadSchema(flags.schema ?? "invoices_due");
      emptyStore(reader);
      const { overdue, checkFirst } = overdueOn(
        reader.rows(schema),
        flags["as-of"],
        disputedKeys(schema, reader.conflicts(schema)),
      );
      const out = resolve(flags.out ?? "drafts");
      mkdirSync(out, { recursive: true });
      const made = drafts(overdue, flags.from ?? "(your name)", flags["as-of"]);
      for (const d of made) {
        const file = join(
          out,
          `${d.customer.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "customer"}.draft.txt`,
        );
        writeFileSync(
          file,
          `DRAFT. NOT SENT: Reader sends nothing. Read it, change it, and send it yourself.\nTo: ${d.to ?? "(no address on file)"}\nSubject: ${d.subject}\n\n${d.body}\n`,
        );
        console.log(`${d.customer}: ${d.invoices.length} overdue; draft ${file}`);
      }
      for (const c of checkFirst) console.log(`check first: ${c.invoice}: ${c.why}`);
      console.log(
        `${overdue.length} overdue invoice${overdue.length === 1 ? "" : "s"} on ${flags["as-of"]}, ${made.length} draft${made.length === 1 ? "" : "s"} written, ${checkFirst.length} to check first. Nothing was sent.`,
      );
      return;
    }
    if (cmd === "contract-check") {
      const { checkContracts, parseUsual } = await import("./contract");
      reader = await openReader();
      const schema = loadSchema(flags.schema ?? "contract_terms");
      const usual = parseUsual(flags.usual ? JSON.parse(readFileSync(flags.usual, "utf8")) : { fields: {} }, schema);
      const rows = reader.rows(schema).map((r) => ({
        key: String(r._key),
        file: (r._file as string | null) ?? null,
        cells: Object.fromEntries(
          schema.fields.map((f) => [
            f.name,
            {
              value: r[f.name] as never,
              unit: (r[`${f.name}__unit`] as string | null) ?? null,
              basis: null,
              raw: String(r[`${f.name}__raw`] ?? ""),
              page: (r[`${f.name}__page`] as number | null) ?? null,
              file: (r[`${f.name}__file`] as string) ?? undefined,
            },
          ]),
        ),
      }));
      emptyStore(reader);
      const found = checkContracts(schema, rows, usual);
      for (const x of found)
        console.log(
          `${x.contract} ${x.field}: ${x.value == null ? "not stated" : `${String(x.value)}${x.unit ? ` ${x.unit}` : ""}`} (printed "${x.raw}", ${x.file ?? "?"}${x.page ? ` p.${x.page}` : ""}); usual: ${x.usual} (${x.from})`,
        );
      console.log(
        `${found.length} term${found.length === 1 ? "" : "s"} differ from the usual, in ${new Set(found.map((x) => x.contract)).size} of ${rows.length} contracts.`,
      );
      if (found.length) process.exitCode = 1;
      return;
    }
    if (cmd === "clean") {
      const file = rest[0];
      if (!file || !existsSync(file))
        throw new Error("Say which file to clean: reader clean <sheet or CSV> [--sheet <name>] [--out <folder>].");
      const { cleanTable, csvCell } = await import("./clean");
      const { tableOfFile } = await import("./cleanFile");
      const table = await tableOfFile(file, flags.sheet);
      const c = cleanTable(table.rows, flags["heading-row"] ? { headingRow: Number(flags["heading-row"]) } : {});
      // The CSV writer guards a cell a spreadsheet would run as a formula; that change goes on the report too.
      const guarded = c.rows.flatMap((r) =>
        r.values.flatMap((v, j) =>
          typeof v === "string" && /^[=+\-@]/.test(v)
            ? [{ row: r.source, column: c.columns[j].name, before: v, after: `'${v}`, why: "written as text so a spreadsheet does not run it as a formula" }]
            : [],
        ),
      );
      if (guarded.length) {
        const all = [...c.changes.map((x, i) => ({ x, k: 0, i })), ...guarded.map((x, i) => ({ x, k: 1, i }))];
        all.sort((a, b) => a.x.row - b.x.row || a.k - b.k || a.i - b.i);
        c.changes = all.map((a) => a.x);
      }
      const out = resolve(flags.out ?? ".");
      mkdirSync(out, { recursive: true });
      const base = join(out, basename(file).replace(/\.[^.]+$/, ""));
      const line = (cells: Array<string | number | null>) => cells.map(csvCell).join(",");
      writeFileSync(
        `${base}.clean.csv`,
        [
          line(c.columns.map((x) => x.name + (x.unit ? ` (${x.unit})` : ""))),
          ...c.rows.map((r) => line(r.values)),
        ].join("\n") + "\n",
      );
      writeFileSync(
        `${base}.changes.csv`,
        [
          line(["row", "column", "before", "after", "why"]),
          ...c.changes.map((x) => line([x.row, x.column, x.before, x.after, x.why])),
        ].join("\n") + "\n",
      );
      console.log(
        `${c.rows.length} rows, ${c.columns.length} columns (headings on row ${c.headingRow}${table.sheet ? `, sheet "${table.sheet}"` : ""}); ${c.changes.length} cells changed.`,
      );
      for (const x of c.columns) console.log(`  ${x.name}: ${x.type}${x.unit ? `, in ${x.unit}` : ""}`);
      for (const n of [...table.notes, ...c.notes]) console.log(`  note: ${n}`);
      console.log(`Wrote ${base}.clean.csv and ${base}.changes.csv (every change: row, column, before, after, why).`);
      return;
    }
    if (cmd === "parsers") {
      reader = await openReader();
      const [what = "list", n] = rest;
      const all = reader.store.parsers();
      if (what === "list") {
        for (const p of all)
          console.log(
            `#${p.id} ${p.schema ?? "a schema not on file"}; ${p.file ? `as in ${p.file}` : "its files are gone"}; used ${p.uses} time${p.uses === 1 ? "" : "s"}; ${p.setAsideAt ? "set aside" : !p.approved ? "not approved" : p.approved.changedSince ? `CHANGED since ${p.approved.by} approved it on ${p.approved.at.slice(0, 10)}` : `approved by ${p.approved.by} on ${p.approved.at.slice(0, 10)}`}`,
          );
        if (!all.length) console.log("No parser is kept yet. One is kept for each layout a model reads.");
        return;
      }
      if (!n || !["show", "approve", "forget", "unforget"].includes(what))
        throw new Error("Say what to do: reader parsers list | show <n> | approve <n> | forget <n> | unforget <n>.");
      if (what === "show") {
        const p = all.find((x) => x.id === Number(n));
        if (!p) throw new Error(`There is no kept parser ${n}. "reader parsers list" gives their numbers.`);
        if (flags.approved === "true" && !p.approved) throw new Error(`Parser ${n} has not been approved.`);
        const program = flags.approved === "true" ? p.approved!.program : p.program;
        if (flags.out) {
          writeFileSync(flags.out, program);
          console.log(`Wrote ${flags.out}.`);
        } else console.log(program);
        return;
      }
      if (what === "approve") {
        const p = reader.store.approveParser(Number(n), { who: flags.who });
        console.log(`Parser ${p.id} is approved by ${p.approved!.by}, as it is now.`);
      } else {
        const p = reader.store.setParserAside(Number(n), what === "unforget");
        console.log(
          p.setAsideAt
            ? `Parser ${p.id} is set aside. The next file of its layout gets a new one, which takes its place.`
            : `Parser ${p.id} is used again.`,
        );
      }
      return;
    }
    if (cmd === "unforget") {
      if (!rest[0]) throw new Error("Say which file: reader unforget <file name>.");
      reader = await openReader();
      const b = reader.unforget(rest[0], { who: flags.who, request: REQUEST });
      console.log(`Brought back ${b.file}: ${b.readings} reading${b.readings === 1 ? "" : "s"} count again.`);
      return;
    }
    if (cmd === "files" || cmd === "forget") {
      reader = await openReader();
      const all = reader.documents();
      if (cmd === "files") {
        for (const d of all) console.log(`${d.addedAt.slice(0, 10)}  ${String(d.bytes).padStart(9)} bytes  ${d.name}`);
        if (!all.length) console.log("No file is on file.");
        return;
      }
      const names = flags["older-than"]
        ? all.filter((d) => d.addedAt.slice(0, 10) < flags["older-than"]).map((d) => d.name)
        : rest;
      if (!names.length)
        throw new Error(
          flags["older-than"]
            ? `No file was added before ${flags["older-than"]}.`
            : "Say which file: reader forget <file name> --yes. `reader files` lists them.",
        );
      // Deleting is for a person to mean: it is not done without --yes, and it says first what it would delete.
      if (flags.yes !== "true") {
        console.log(
          `This would ${flags.erase === "true" ? "delete for good" : "set aside (reader unforget brings it back)"} ${names.length} file${names.length === 1 ? "" : "s"} and everything read from ${names.length === 1 ? "it" : "them"}: ${names.join(", ")}.\nIt cannot be undone. Say it again with --yes.`,
        );
        process.exitCode = 1;
        return;
      }
      for (const n of names) {
        const f = reader.forget(n, { erase: flags.erase === "true", who: flags.who, request: REQUEST });
        console.log(
          `${f.erased ? "Erased" : "Forgot"} ${f.file}: ${f.readings} reading${f.readings === 1 ? "" : "s"} ${f.erased ? "deleted" : "set aside"}; ${f.rowsGone} row${f.rowsGone === 1 ? "" : "s"} no other file states ${f.rowsGone === 1 ? "is" : "are"} gone.`,
        );
      }
      return;
    }
    if (cmd === "runs") {
      reader = await openReader();
      if (flags.detail) {
        const [run] = reader.runs(1, Number(flags.detail));
        if (!run) throw new Error(`There is no run ${flags.detail}.`);
        console.log(runDetail(run).join("\n"));
        return;
      }
      for (const r of reader.runs(Number(flags.limit) || 20))
        console.log(
          `#${r.id} ${r.status} ${r.file} [${r.schema}] ${r.rows_stored ?? 0} stored${r.cache_hit ? ", kept parser" : ""}${(r.flags as string[]).length ? `, ${(r.flags as string[]).length} flags` : ""}${r.failed_why ? `: ${r.failed_why}` : ""}\n    ${runCost(r)}`,
        );
      return;
    }
    const schema = need();
    reader = await openReader();
    switch (cmd) {
      case "read": {
        if (!rest.length) throw new Error("Say which files to read.");
        if (flags["dry-run"]) {
          for (const f of rest) {
            const p = await reader.plan(
              { file: f, schema, sourceKind: flags.source ?? null },
              { count: flags.count === "true" },
            );
            console.log(
              `${p.file}: ${p.pages} page${p.pages === 1 ? "" : "s"}${p.noTextPages.length ? ` (no text on ${p.noTextPages.join(", ")})` : ""}; layout ${p.fingerprint.slice(0, 12)}; ${p.parserKept ? "a parser is kept for this layout and would be sent to run first" : "no parser is kept for this layout, so one would be written"}.`,
            );
            console.log(
              `  Model: ${p.model}. The instruction is ${p.instruction.length.toLocaleString("en-US")} characters. Sent to the model's sandbox:`,
            );
            for (const u of p.uploads) console.log(`    ${u.name} (${u.bytes.toLocaleString("en-US")} bytes)`);
            if (p.inputTokens != null)
              console.log(
                `  Measured by the vendor's free count: ${p.inputTokens.toLocaleString("en-US")} tokens for the instruction and the file's text, for the first step. Each later sandbox step reads the conversation again.`,
              );
            if (flags["show-instruction"]) console.log(`\n${p.instruction}\n`);
          }
          console.log("Dry run: no call was made and nothing was stored.");
          break;
        }
        let bad = 0;
        for (const f of rest) {
          const r = await reader.read({
            file: f,
            schema,
            sourceKind: flags.source ?? null,
            map: flags.map ? JSON.parse(readFileSync(flags.map, "utf8")) : undefined,
            onStep: (s) => console.error(`  · ${s}`),
          });
          printResult(r);
          if (r.status === "failed") bad++;
          if (flags.log && r.runId != null)
            console.log(`    record: ${writeRunLog(flags.log, reader.runs(1, r.runId)[0])}`);
        }
        if (bad) process.exitCode = 1;
        break;
      }
      case "watch": {
        const dir = rest[0];
        if (!dir || !existsSync(dir)) throw new Error("Say which folder to watch: reader watch <folder> --schema <s>.");
        const { watch, watchOnce } = await import("./watch");
        const o = {
          schema,
          sourceKind: flags.source ?? null,
          map: flags.map ? JSON.parse(readFileSync(flags.map, "utf8")) : undefined,
          onResult: (r: { file: string; how: string; said: string; movedTo: string }) =>
            console.log(`${r.said}\n    read by ${r.how}; moved to ${r.movedTo}`),
        };
        if (flags.once === "true") {
          const got = await watchOnce(reader, dir, o);
          if (!got.length) console.log("Nothing is waiting in that folder.");
          break;
        }
        const stop = new AbortController();
        process.on("SIGINT", () => stop.abort());
        console.log(
          `Watching ${resolve(dir)} for ${schema.name} files. Model: ${reader.model}. Process ${process.pid}; stop it with Ctrl-C.`,
        );
        await watch(reader, dir, { ...o, signal: stop.signal });
        break;
      }
      case "rows":
        emptyStore(reader);
        printRows(schema, reader.rows(schema));
        break;
      case "export": {
        const format = flags.format === "json" ? "json" : "csv";
        const out = reader.export(schema, format, { plain: flags.plain === "true" });
        if (flags.out) {
          writeFileSync(flags.out, out);
          console.log(`Wrote ${flags.out}`);
        } else process.stdout.write(out);
        break;
      }
      case "conflicts":
        emptyStore(reader);
        for (const c of reader.conflicts(schema))
          console.log(
            `${c.kind === "within_file" ? "in one file" : "across files"}: ${c.rowKey} ${c.field}: ${c.shown.value}${c.shown.unit ? ` ${c.shown.unit}` : ""} "${c.shown.raw}" (${c.shown.file}${c.shown.source ? `, ${c.shown.source}` : ""}, p.${c.shown.page ?? "?"}, shown) against ${c.other.value}${c.other.unit ? ` ${c.other.unit}` : ""} "${c.other.raw}" (${c.other.file}${c.other.source ? `, ${c.other.source}` : ""}, p.${c.other.page ?? "?"}); ${c.why}${c.settled ? ` [settled by ${c.settled.who}]` : ""}`,
          );
        break;
      case "history":
        if (!flags.key) throw new Error("Say which row: --key <key>.");
        console.log(JSON.stringify(reader.history(schema, flags.key.toLowerCase()), null, 2));
        break;
      case "compare": {
        const id = Number(rest[0]);
        if (!Number.isInteger(id) || !rest[1])
          throw new Error("Say which run and which key: reader compare <run> <key.json> --schema <s>.");
        const key = JSON.parse(readFileSync(rest[1], "utf8")) as AnswerKey;
        if (key.schema !== schema.name)
          throw new Error(`That key is for the schema "${key.schema}", not "${schema.name}".`);
        const rows = reader.store.readingsOfRun(id);
        if (!rows.length && key.rows.length)
          console.log(
            `Run ${id} has no rows on file (it failed, was held, or a later read of the same file replaced it).`,
          );
        const s = score(schema, key, rows);
        console.log(scoreSaid(s).join("\n"));
        if (s.wrong + s.missed + s.invented) process.exitCode = 1;
        break;
      }
      case "comment": {
        if (!flags.key || !flags.field || !flags.say)
          throw new Error(
            'Say which value and what: reader comment --schema <s> --key <key> --field <field> --say "<words>".',
          );
        console.log(`Noted (number ${reader.comment(schema, flags.key, flags.field, flags.say, flags.who)}).`);
        break;
      }
      case "comments":
        for (const c of reader.comments(schema, flags.key, flags.field))
          console.log(`#${c.id} ${c.at.slice(0, 10)} ${c.who} on ${c.rowKey} ${c.field}: ${c.said}`);
        break;
      case "correct":
      case "confirm": {
        if (cmd === "confirm" && flags.file) {
          const got = reader.confirmFile(schema, flags.file, { who: flags.who, why: flags.why, request: REQUEST });
          console.log(
            `Confirmed ${got.confirmed} value${got.confirmed === 1 ? "" : "s"} from ${flags.file}. ${got.left.length} left for you to look at${got.left.length ? ":" : "."}`,
          );
          for (const l of got.left) console.log(`  ${l.row} ${l.field}: ${l.why}`);
          break;
        }
        if (!flags.key || !flags.field)
          throw new Error(
            `Say which value: reader ${cmd} --schema <s> --key <key> --field <field>${cmd === "correct" ? " --value <value>" : ""}.`,
          );
        const by = { who: flags.who, why: flags.why, request: REQUEST };
        if (cmd === "confirm") {
          console.log(
            `Confirmed (number ${reader.confirm(schema, flags.key, flags.field, by)}): ${flags.field} of ${flags.key} is marked as checked for as long as this value shows.`,
          );
          break;
        }
        if (flags.value === undefined)
          throw new Error('Say the right value: --value <value> (or "--value none" when the file should state none).');
        const f = schema.fields.find((x) => x.name === flags.field);
        const typed = f ? valueFromText(f, flags.value) : flags.value;
        const id = reader.correct(
          schema,
          flags.key,
          flags.field,
          { value: typed, unit: flags.unit, basis: flags.basis },
          by,
        );
        console.log(
          `Corrected (number ${id}): ${flags.field} of ${flags.key} now shows ${typed === null ? "no value" : typed}. Every file's own reading is kept. To take it back: reader undo ${id} --schema ${flags.schema}`,
        );
        break;
      }
      case "series": {
        const o = { sameDay: flags["every-reading"] === "true" ? ("all" as const) : ("one" as const) };
        const out =
          flags.format === "json"
            ? JSON.stringify(reader.series(schema, o), null, 1) + "\n"
            : reader.seriesCsv(schema, flags.shape === "long" ? "long" : "wide", o);
        if (flags.out) {
          writeFileSync(flags.out, out);
          console.log(`Wrote ${flags.out}`);
        } else process.stdout.write(out);
        break;
      }
      case "gaps": {
        if (flags.every && !["month", "quarter", "week", "day"].includes(flags.every))
          throw new Error("--every is month, quarter, week or day.");
        const g = reader.gaps(schema, flags.every as "month" | undefined);
        console.log(
          `${g.dates.length} date${g.dates.length === 1 ? "" : "s"} on file: ${g.dates.join(", ") || "none"}.`,
        );
        if (flags.every)
          console.log(
            g.noFile.length
              ? `No file was read for: ${g.noFile.join(", ")} (one was expected every ${flags.every}).`
              : `A file was read for every ${flags.every} from the first to the last.`,
          );
        for (const m of g.missing)
          console.log(`${m.key}: listed from ${m.first} to ${m.last}, but not on ${m.absent.join(", ")}`);
        if (!g.missing.length) console.log("No row is missing between its first and last date.");
        if (g.notInLatest.length)
          console.log(
            `Not in the latest file (gone, or left out; the files do not say which): ${g.notInLatest.join(", ")}`,
          );
        if (g.newInLatest.length) console.log(`New in the latest file: ${g.newInLatest.join(", ")}`);
        console.log("Nothing is filled in: a missing month stays missing.");
        break;
      }
      case "diff": {
        const d = reader.diff(schema, flags.from, flags.to);
        console.log(
          `From ${d.from} to ${d.to}: ${d.appeared.length} appeared, ${d.gone.length} no longer listed, ${d.changed.length} value${d.changed.length === 1 ? "" : "s"} changed, ${d.unchanged} row${d.unchanged === 1 ? "" : "s"} the same.`,
        );
        if (d.appeared.length) console.log(`Appeared: ${d.appeared.join(", ")}`);
        if (d.gone.length) console.log(`No longer listed: ${d.gone.join(", ")}`);
        const say = (v: unknown) => (v == null ? "not stated" : String(v));
        for (const c of d.changed)
          console.log(
            `${c.key} ${c.field}: ${say(c.from)} to ${say(c.to)}${c.unit ? ` ${c.unit}` : ""}${c.by != null ? ` (${c.by > 0 ? "+" : ""}${c.by}${c.share != null ? `, ${c.share > 0 ? "+" : ""}${Math.round(c.share * 1000) / 10}%` : ""})` : ""}`,
          );
        break;
      }
      case "settle": {
        if (!flags.key || !flags.field || !flags.file)
          throw new Error(
            "Say which value and whose: reader settle --schema <s> --key <key> --field <field> --file <the file whose value should show>.",
          );
        const id = reader.settle(
          schema,
          flags.key,
          flags.field,
          { file: flags.file, source: flags.source ?? null },
          { who: flags.who, why: flags.why, request: REQUEST },
        );
        console.log(
          `Settled (number ${id}): ${flags.field} of ${flags.key} shows the value from ${flags.file}${flags.source ? ` (${flags.source})` : ""}. To take it back: reader undo ${id} --schema ${flags.schema}`,
        );
        break;
      }
      case "corrections":
        if (flags.format === "csv") {
          // WHAT A PERSON CHANGED, AS A REPORT: one line each, for whoever has to sign it off.
          const cell = (v: unknown) => {
            const t = v == null ? "" : String(v);
            const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
            return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
          };
          const out =
            [
              "number,when,who,what,row,field,was,was_printed_as,now,unit,chosen_from_file,why,undone_at,undone_by,request",
              ...reader
                .corrections(schema)
                .map((c) =>
                  [
                    c.id,
                    c.at,
                    c.who,
                    c.kind === "confirm" ? "confirmed" : c.kind === "settle" ? "chose between files" : "corrected",
                    c.rowKey,
                    c.field,
                    c.was.value,
                    c.was.raw,
                    c.value,
                    c.unit,
                    c.file,
                    c.why,
                    c.undoneAt,
                    c.undoneBy,
                    c.request,
                  ]
                    .map(cell)
                    .join(","),
                ),
            ].join("\n") + "\n";
          if (flags.out) {
            writeFileSync(flags.out, out);
            console.log(`Wrote ${flags.out}`);
          } else process.stdout.write(out);
        } else
          for (const c of reader.corrections(schema))
            console.log(
              `#${c.id} ${c.at.slice(0, 10)} ${c.who} ${c.kind === "confirm" ? "confirmed" : c.kind === "settle" ? `chose ${c.file}'s value for` : "corrected"} ${c.rowKey} ${c.field}: ${c.kind === "confirm" ? `${c.value}${c.unit ? ` ${c.unit}` : ""}` : `${c.was.value ?? `[${c.was.raw}]`} to ${c.value ?? "no value"}${c.unit ? ` ${c.unit}` : ""}`}${c.why ? ` ("${c.why}")` : ""}${c.undoneAt ? " (undone)" : ""}`,
            );
        break;
      case "undo": {
        const id = Number(rest[0]);
        if (!Number.isInteger(id)) throw new Error("Say which correction: reader undo <number> --schema <s>.");
        reader.undo(schema, id, { who: flags.who, request: REQUEST });
        console.log(`Correction ${id} is undone; the row shows what the files say again.`);
        break;
      }
      case "release": {
        const id = Number(rest[0]);
        if (!Number.isInteger(id)) throw new Error("Say which run: reader release <run> --schema <s>.");
        const r = reader.release(schema, id);
        console.log(`Released run ${id}: ${r.stored} rows now showing, ${r.conflicts.length} disagreements recorded.`);
        break;
      }
      default:
        throw new Error(`"${cmd}" is not a command. Try: reader help`);
    }
  } finally {
    // The guard may still need the store if the process is stopped later; a closed one is not used again.
    reader?.close();
    reader = null;
  }
}

// Piped into a command that stops reading early (head): end quietly.
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EPIPE") process.exit(0);
  throw e;
});
guardRuns(
  () => reader?.store ?? null,
  () => finished,
);
main()
  .then(() => {
    finished = true;
  })
  .catch((e: unknown) => {
    console.error((e as Error)?.message ?? e);
    process.exit(1);
  });
