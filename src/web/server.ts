/**
 * THE WEB SCREEN: one page, served from this machine to this machine only (127.0.0.1). Pick a schema, drop files, see the
 * typed rows with where each value came from, and take them out as CSV or JSON. No account, no upload to anywhere but the
 * model's own API when a key is set. It refuses a request that names another host, and a write that did not come from its
 * own page.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openReader, type Reader } from "../index";
import type { Scorecard } from "../eval";
import { log } from "../log";
import { loadSchema, parseSchema, starterSchemas, type Schema } from "../schema";
import { valueFromText } from "../handback";
import { parseMap } from "../mapread";
import { fingerprintOf, pagesOf } from "../pages";
import { csvLines, splitRow } from "../rowCells";
import { fileText } from "../text";
import { pagePicture } from "../pdfwords";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The screen's own files, by the path each is asked for at. */
const STATIC: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", type: "text/javascript; charset=utf-8" },
  "/app.css": { file: "app.css", type: "text/css; charset=utf-8" },
};

/** The largest file the screen takes. */
const MAX_FILE_MB = 50;

/** The body of a change made from the screen: what each part may be. Anything else is refused at the door. */
const CHANGE = z
  .object({
    schema: z.string().optional(),
    key: z.string().optional(),
    field: z.string().optional(),
    value: z.union([z.string(), z.number(), z.boolean()]).optional(),
    unit: z.string().optional(),
    who: z.string().optional(),
    why: z.string().optional(),
    id: z.number().int().positive().optional(),
    file: z.string().optional(),
    source: z.string().nullable().optional(),
  })
  .strict();

export async function serve(
  port: number,
  opts: {
    dataDir?: string;
    quiet?: boolean;
    /** Serve a reader that is already open; it is then not closed here. */ reader?: Reader;
    /** Where the scorecards are; the repository's own unless given. */ scorecards?: string;
  } = {},
): Promise<{ close: () => Promise<void>; port: number }> {
  const reader = opts.reader ?? (await openReader({ dataDir: opts.dataDir }));
  const own = join(reader.store.dir, "schemas");
  mkdirSync(own, { recursive: true });
  const schemas = (): Schema[] => [
    ...starterSchemas().map((n) => loadSchema(n)),
    ...readdirSync(own)
      .filter((f) => f.endsWith(".json"))
      .map((f) => parseSchema(JSON.parse(readFileSync(join(own, f), "utf8")))),
  ];
  const schemaOf = (name: string | null): Schema => {
    const s = schemas()
      .filter((x) => x.name === name)
      .pop();
    if (!s) throw new Error(`No schema "${name}".`);
    return s;
  };
  const body = (req: IncomingMessage, mostBytes: number) =>
    new Promise<Buffer>((ok, bad) => {
      const parts: Buffer[] = [];
      let n = 0;
      req.on("data", (c: Buffer) => {
        n += c.length;
        if (n > mostBytes) {
          bad(new Error(`That is over ${MAX_FILE_MB} MB, the most this screen takes.`));
          req.destroy();
        } else parts.push(c);
      });
      req.on("end", () => ok(Buffer.concat(parts)));
      req.on("error", bad);
    });
  const send = (res: ServerResponse, status: number, type: string, text: string, more: Record<string, string> = {}) => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      ...more,
    });
    res.end(text);
  };
  const json = (res: ServerResponse, status: number, v: unknown) =>
    send(res, status, "application/json; charset=utf-8", JSON.stringify(v));

  const server = createServer(async (req, res) => {
    const began = Date.now();
    // One line per request: its route, status and time. The query string is left out, because it can hold a file's name.
    if (!opts.quiet)
      res.on("finish", () =>
        log("info", "request", {
          method: req.method ?? "",
          path: (req.url ?? "").split("?")[0],
          status: res.statusCode,
          ms: Date.now() - began,
        }),
      );
    try {
      // Only this machine, by its own name: a page on another site cannot reach the screen through a borrowed host name.
      const host = (req.headers.host ?? "").split(":")[0];
      if (host !== "127.0.0.1" && host !== "localhost")
        return json(res, 403, { error: "This screen answers on this machine only." });
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const p = url.pathname,
        name = url.searchParams.get("schema");
      // The screen itself: three files, read from disk as they are. No script or style is written into the page, so the page's
      // own policy can forbid any that is.
      const asset = STATIC[p];
      if (req.method === "GET" && asset)
        return send(res, 200, asset.type, readFileSync(join(HERE, "static", asset.file), "utf8"));
      // HEALTH, for whatever watches the process: can the store be read right now. It gives a count and no data of any file.
      if (req.method === "GET" && p === "/health") {
        try {
          return json(res, 200, { ok: true, model: reader.model, files: reader.documents().length });
        } catch (e) {
          return json(res, 503, {
            ok: false,
            error: `the store cannot be read: ${(e as Error)?.message ?? String(e)}`,
          });
        }
      }
      // METRICS, in the plain text form collectors read: counts only, never a name or a value.
      if (req.method === "GET" && p === "/metrics") {
        const m = reader.store.metrics();
        const lines = Object.entries(m.runs).map(([k, n]) => `reader_runs{status="${k}"} ${n}`);
        lines.unshift("# HELP reader_runs Reads, by how they ended.", "# TYPE reader_runs gauge");
        lines.push("# HELP reader_queue Files in the queue, by state.", "# TYPE reader_queue gauge");
        for (const [k, n] of Object.entries(m.queue)) lines.push(`reader_queue{state="${k}"} ${n}`);
        for (const [name, help, n] of [
          ["reader_files", "Files on file.", m.files],
          ["reader_readings", "Readings that count.", m.readings],
          ["reader_tokens_in", "Tokens the model said it took in, over all runs.", m.tokensIn],
          ["reader_tokens_out", "Tokens the model said it wrote, over all runs.", m.tokensOut],
          ["reader_estimated_usd", "Estimated cost of all runs, in US dollars. The vendor's bill is the truth.", m.usd],
        ] as const)
          lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, `${name} ${n}`);
        return send(res, 200, "text/plain; version=0.0.4; charset=utf-8", `${lines.join("\n")}\n`);
      }
      // WHAT CHANGED BETWEEN TWO DATES (the last two unless given). With fewer than two dates there is nothing to compare.
      if (req.method === "GET" && p === "/api/diff") {
        const s = schemaOf(name);
        const dates = Array.from(new Set(reader.series(s).map((r) => r.date))).sort();
        if (dates.length < 2) return json(res, 200, { dates, diff: null });
        const day = (k: string) => {
          const v = url.searchParams.get(k) || undefined;
          if (v && !dates.includes(v)) throw new Error(`Nothing was read for ${v}.`);
          return v;
        };
        return json(res, 200, { dates, diff: reader.diff(s, day("from"), day("to")) });
      }
      // THE SCORECARDS OF THE LAST EVALS, as their files have them: which reader, how many documents, the five outcomes.
      if (req.method === "GET" && p === "/api/scorecards") {
        const dir = opts.scorecards ?? join(HERE, "..", "..", "eval", "scorecards");
        const cards = existsSync(dir)
          ? readdirSync(dir)
              .filter((f) => f.endsWith(".json"))
              .sort()
              .map((f) => {
                const c = JSON.parse(readFileSync(join(dir, f), "utf8")) as Scorecard;
                return { name: f.slice(0, -5), model: c.model, totals: c.totals, skipped: c.skipped ?? [] };
              })
          : [];
        return json(res, 200, { cards });
      }
      if (req.method === "GET" && p === "/api/schemas")
        return json(res, 200, {
          model: reader.model,
          standIn: reader.model.startsWith("stand-in"),
          schemas: schemas(),
        });
      // WHAT NEEDS A PERSON'S EYE: every value kept as words with no typed value, and the flags of each file's last read. (The
      // disagreements are with the rows.) Each is something Reader could not settle by itself and did not guess at.
      if (req.method === "GET" && p === "/api/review") {
        const s = schemaOf(name);
        const kept = reader.rows(s).flatMap((r) =>
          s.fields
            .filter((f) => r[f.name] == null && r[`${f.name}__raw`] !== "Not stated")
            .map((f) => ({
              reading: r._reading_id,
              key: r._key,
              row: r[s.key[0]],
              field: f.name,
              raw: r[`${f.name}__raw`],
              file: r[`${f.name}__file`],
              page: r[`${f.name}__page`],
            })),
        );
        const seen = new Set<string>();
        const flagged = reader
          .runs(200)
          .filter((r) => r.schema === s.name && !seen.has(String(r.file)) && seen.add(String(r.file)))
          .filter((r) => (r.flags as string[]).length || r.status !== "saved")
          .map((r) => ({ run: r.id, file: r.file, status: r.status, said: r.failed_why ?? null, flags: r.flags }));
        return json(res, 200, { kept, flagged, corrections: reader.corrections(s).filter((c) => !c.undoneAt) });
      }
      if (req.method === "GET" && p === "/api/rows") {
        const s = schemaOf(name);
        return json(res, 200, { rows: reader.rows(s), conflicts: reader.conflicts(s) });
      }
      // WHERE ONE VALUE CAME FROM: its printed words, its page's text, and what every other reading of that row said for the field.
      if (req.method === "GET" && p === "/api/source") {
        const s = schemaOf(name),
          field = url.searchParams.get("field") ?? "";
        if (!s.fields.some((f) => f.name === field)) throw new Error(`"${field}" is no field of ${s.name}.`);
        const row = reader.rows(s).find((r) => String(r._reading_id) === url.searchParams.get("reading"));
        if (!row) throw new Error("That row is not in the table any more. Load the page again.");
        const file = (row[`${field}__file`] as string | null) ?? null,
          page = (row[`${field}__page`] as number | null) ?? null;
        const readings =
          row._key == null
            ? []
            : reader.history(s, String(row._key)).map((h) => {
                const c = (
                  h.cells as Record<
                    string,
                    { value: unknown; unit: string | null; basis: string | null; raw: string; page: number | null }
                  >
                )[field];
                return {
                  file: h.file,
                  source: h.stated_source,
                  kind: h.source_kind,
                  day: h.observed_on,
                  twice: !!h.dup,
                  ...(c ?? { value: null, unit: null, basis: null, raw: "Not stated", page: null }),
                };
              });
        return json(res, 200, {
          field,
          value: row[field] ?? null,
          unit: row[`${field}__unit`] ?? null,
          basis: row[`${field}__basis`] ?? null,
          raw: row[`${field}__raw`] ?? "Not stated",
          page,
          file,
          cell: row[`${field}__cell`] ?? null,
          comments: row._key == null ? [] : reader.comments(s, String(row._key), field),
          key: row._key ?? null,
          by: row[`${field}__by`] ?? null,
          isKey: s.key.includes(field),
          unitShown: row[`${field}__unit`] ?? null,
          pageText: file && page ? reader.store.pageText(file, page) : null,
          placed: reader.box(s, Number(row._reading_id), field),
          layout: file && page ? reader.store.runsOf(file, page) : null,
          sheet: file && page ? (reader.store.pageOf(file, page)?.label ?? null) : null,
          readings,
        });
      }
      // A PICTURE OF A PDF'S PAGE, made here from the file as it was given.
      if (req.method === "GET" && p === "/api/page.png") {
        const file = url.searchParams.get("file") ?? "",
          pageNo = Number(url.searchParams.get("page"));
        const bytes =
          /\.pdf$/i.test(file) && Number.isInteger(pageNo) && pageNo > 0 ? reader.store.originalOf(file) : null;
        if (!bytes) throw new Error("There is no such page of a PDF on file.");
        const pic = await pagePicture(bytes, pageNo);
        res.writeHead(200, {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(pic.png);
        return;
      }
      if (req.method === "GET" && p === "/api/export") {
        const s = schemaOf(name),
          format = url.searchParams.get("format") ?? "csv";
        if (format !== "csv" && format !== "json") throw new Error(`The format is csv or json, not "${format}".`);
        return send(
          res,
          200,
          format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
          reader.export(s, format),
          { "Content-Disposition": `attachment; filename="${s.name}.${format}"` },
        );
      }
      if (req.method === "POST") {
        // A write must carry the page's own header, which another site's form cannot send.
        if (req.headers["x-reader"] !== "1") return json(res, 403, { error: "Not from this screen." });
        // A PERSON'S OWN WORD ON A VALUE: correct it, confirm it, or take a correction back.
        if (
          p === "/api/correct" ||
          p === "/api/confirm" ||
          p === "/api/undo" ||
          p === "/api/settle" ||
          p === "/api/comment"
        ) {
          // One id for this request: every change it makes carries it, so a change can be traced to the call that asked.
          const request = `web-${randomUUID()}`;
          const shape = CHANGE.safeParse(JSON.parse((await body(req, 20_000)).toString("utf8")));
          if (!shape.success)
            throw new Error(
              `That request is not in the right shape (${shape.error.issues[0].path.join(".") || "the body"}).`,
            );
          const b = shape.data;
          const s = schemaOf(b.schema ?? null);
          if (p === "/api/undo") {
            reader.undo(s, Number(b.id), { who: b.who, request });
            return json(res, 200, { undone: Number(b.id) });
          }
          if (p === "/api/comment")
            return json(res, 200, {
              id: reader.comment(s, String(b.key ?? ""), String(b.field ?? ""), String(b.value ?? ""), b.who),
            });
          if (p === "/api/settle")
            return json(res, 200, {
              id: reader.settle(
                s,
                String(b.key ?? ""),
                String(b.field ?? ""),
                { file: String(b.file ?? ""), source: b.source ?? null },
                { who: b.who, why: b.why, request },
              ),
            });
          const f = s.fields.find((x) => x.name === b.field);
          if (!f || !b.key) throw new Error("Say which row and which field.");
          const by = { who: b.who, why: b.why, request };
          return json(res, 200, {
            id:
              p === "/api/confirm"
                ? reader.confirm(s, b.key, f.name, by)
                : reader.correct(
                    s,
                    b.key,
                    f.name,
                    { value: valueFromText(f, String(b.value ?? "")), unit: b.unit || undefined },
                    by,
                  ),
          });
        }
        if (p === "/api/schema") {
          const s = parseSchema(JSON.parse((await body(req, 200_000)).toString("utf8")));
          if (starterSchemas().includes(s.name))
            throw new Error(`"${s.name}" is a starter schema's name. Give yours another name.`);
          writeFileSync(join(own, `${s.name}.json`), JSON.stringify(s, null, 2));
          return json(res, 200, { saved: s.name });
        }
        // A LOOK AT A FILE BEFORE IT IS READ, for writing a column map: its first lines as cells, and the map saved for its layout
        // if there is one. Nothing is stored and no model is asked.
        if (p === "/api/peek") {
          const s = schemaOf(name),
            fileName = (url.searchParams.get("name") ?? "file").replace(/[\\/]/g, "-");
          const bytes = await body(req, MAX_FILE_MB * 1024 * 1024);
          const { text } = await fileText(fileName, bytes);
          const pages = pagesOf(text);
          if ((pages.length > 1 && !pages.every((pg) => pg.label != null)) || /\.pdf$/i.test(fileName))
            return json(res, 200, {
              mappable: false,
              why: "A column map reads a sheet, a CSV or a text table. A PDF needs a model.",
            });
          const fingerprint = fingerprintOf(pages);
          const savedMap = reader.store.savedMap(s, pages);
          const sheets =
            pages[0].label != null
              ? pages.map((pg) => ({
                  name: pg.label!,
                  separator: null as string | null,
                  lines: pg.text
                    .split("\n")
                    .slice(1, 41)
                    .map((l) => l.split("\t").map((c) => c.trim())),
                }))
              : [
                  (() => {
                    // The separator that gives the most lines the same number of cells, of the ones a file is usually written with.
                    const lines = text.split("\n").slice(0, 60);
                    const best = [",", ";", "\t", "|"]
                      .map((sep) => {
                        const n = lines.map((l) => splitRow(l, sep).length).filter((c) => c > 1);
                        const top = Math.max(0, ...Array.from(new Set(n)).map((c) => n.filter((x) => x === c).length));
                        return { sep, top };
                      })
                      .sort((a, b) => b.top - a.top)[0];
                    const sep = best.top >= 2 ? best.sep : "fixed";
                    return {
                      name: "",
                      separator: sep,
                      lines:
                        sep === "fixed"
                          ? lines.slice(0, 40).map((l) =>
                              l
                                .trim()
                                .split(/\s{2,}/)
                                .map((c) => c.trim()),
                            )
                          : csvLines(lines.join("\n"), sep)
                              .slice(0, 40)
                              .map((l) => splitRow(l.text, sep)),
                    };
                  })(),
                ];
          return json(res, 200, { mappable: true, fingerprint, sheets, savedMap });
        }
        if (p === "/api/read") {
          const s = schemaOf(name),
            fileName = (url.searchParams.get("name") ?? "file").replace(/[\\/]/g, "-");
          const given = url.searchParams.get("map");
          const map = given ? parseMap(JSON.parse(given), s) : undefined;
          const bytes = await body(req, MAX_FILE_MB * 1024 * 1024);
          const result = await reader.read({
            file: { name: fileName, bytes },
            schema: s,
            sourceKind: url.searchParams.get("source") || null,
            map,
          });
          // A map that read its file is kept for the layout, so the next file of that layout is read with one click.
          if (map && result.status === "saved")
            reader.store.saveMap(s, pagesOf((await fileText(fileName, bytes)).text), map);
          return json(res, 200, result);
        }
      }
      return json(res, 404, { error: "Nothing here." });
    } catch (e) {
      if (res.headersSent) return;
      if (e instanceof SyntaxError) return json(res, 400, { error: "That is not whole JSON." });
      // Reader's own refusals are plain errors written for the person. Anything else (a database error, a fault in the
      // code) would show internals, so the person gets one sentence and the log gets what it was.
      if (e instanceof Error && e.constructor === Error && !("code" in e)) return json(res, 400, { error: e.message });
      log("error", "request_failed", { path: (req.url ?? "").split("?")[0], kind: (e as Error)?.name ?? "unknown" });
      console.error(e);
      json(res, 500, {
        error: "Something went wrong inside Reader. Nothing was changed by this request; see its log.",
      });
    }
  });
  await new Promise<void>((ok, bad) => {
    server.once("error", bad);
    server.listen(port, "127.0.0.1", ok);
  });
  const at = (server.address() as { port: number }).port;
  if (!opts.quiet)
    console.log(
      `Reader is at http://127.0.0.1:${at} (this machine only). Model: ${reader.model}. Process ${process.pid}; stop it with Ctrl-C.`,
    );
  return {
    port: at,
    close: () =>
      new Promise<void>((ok) =>
        server.close(() => {
          if (!opts.reader) reader.close();
          ok();
        }),
      ),
  };
}
