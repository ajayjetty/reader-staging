/**
 * THE WEB SCREEN: one page, served from this machine to this machine only (127.0.0.1). Pick a schema, drop files, see the
 * typed rows with where each value came from, and take them out as CSV or JSON. No account, no upload to anywhere but the
 * model's own API when a key is set. It refuses a request that names another host, and a write that did not come from its
 * own page.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { openReader } from "../index";
import { loadSchema, parseSchema, starterSchemas, type Schema } from "../schema";
import { PAGE } from "./page";

/** The largest file the screen takes. */
export const MAX_FILE_MB = 50;

export async function serve(port: number, opts: { dataDir?: string; quiet?: boolean } = {}): Promise<{ close: () => Promise<void>; port: number }> {
  const reader = await openReader({ dataDir: opts.dataDir });
  const own = join(reader.store.dir, "schemas");
  mkdirSync(own, { recursive: true });
  const schemas = (): Schema[] => [
    ...starterSchemas().map((n) => loadSchema(n)),
    ...readdirSync(own).filter((f) => f.endsWith(".json")).map((f) => parseSchema(JSON.parse(readFileSync(join(own, f), "utf8")))),
  ];
  const schemaOf = (name: string | null): Schema => {
    const s = schemas().filter((x) => x.name === name).pop();
    if (!s) throw new Error(`No schema "${name}".`);
    return s;
  };
  const body = (req: IncomingMessage, mostBytes: number) => new Promise<Buffer>((ok, bad) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (c: Buffer) => { n += c.length; if (n > mostBytes) { bad(new Error(`That is over ${MAX_FILE_MB} MB, the most this screen takes.`)); req.destroy(); } else parts.push(c); });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", bad);
  });
  const send = (res: ServerResponse, status: number, type: string, text: string, more: Record<string, string> = {}) => {
    res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'", ...more });
    res.end(text);
  };
  const json = (res: ServerResponse, status: number, v: unknown) => send(res, status, "application/json; charset=utf-8", JSON.stringify(v));

  const server = createServer(async (req, res) => {
    try {
      // Only this machine, by its own name: a page on another site cannot reach the screen through a borrowed host name.
      const host = (req.headers.host ?? "").split(":")[0];
      if (host !== "127.0.0.1" && host !== "localhost") return json(res, 403, { error: "This screen answers on this machine only." });
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const p = url.pathname, name = url.searchParams.get("schema");
      if (req.method === "GET" && p === "/") return send(res, 200, "text/html; charset=utf-8", PAGE);
      if (req.method === "GET" && p === "/api/schemas") return json(res, 200, { model: reader.model, standIn: reader.model.startsWith("stand-in"), schemas: schemas() });
      if (req.method === "GET" && p === "/api/rows") { const s = schemaOf(name); return json(res, 200, { rows: reader.rows(s), conflicts: reader.conflicts(s) }); }
      // WHERE ONE VALUE CAME FROM: its printed words, its page's text, and what every other reading of that row said for the field.
      if (req.method === "GET" && p === "/api/source") {
        const s = schemaOf(name), field = url.searchParams.get("field") ?? "";
        if (!s.fields.some((f) => f.name === field)) throw new Error(`"${field}" is no field of ${s.name}.`);
        const row = reader.rows(s).find((r) => String(r._reading_id) === url.searchParams.get("reading"));
        if (!row) throw new Error("That row is not in the table any more. Load the page again.");
        const file = (row[`${field}__file`] as string | null) ?? null, page = (row[`${field}__page`] as number | null) ?? null;
        const readings = row._key == null ? [] : reader.history(s, String(row._key)).map((h) => {
          const c = (h.cells as Record<string, { value: unknown; unit: string | null; basis: string | null; raw: string; page: number | null }>)[field];
          return { file: h.file, source: h.stated_source, kind: h.source_kind, day: h.observed_on, twice: !!h.dup, ...(c ?? { value: null, unit: null, basis: null, raw: "Not stated", page: null }) };
        });
        return json(res, 200, { field, value: row[field] ?? null, unit: row[`${field}__unit`] ?? null, basis: row[`${field}__basis`] ?? null, raw: row[`${field}__raw`] ?? "Not stated", page, file,
          pageText: file && page ? reader.store.pageText(file, page) : null, readings });
      }
      if (req.method === "GET" && p === "/api/export") {
        const s = schemaOf(name), format = url.searchParams.get("format") === "json" ? "json" : "csv";
        return send(res, 200, format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8", reader.export(s, format), { "Content-Disposition": `attachment; filename="${s.name}.${format}"` });
      }
      if (req.method === "POST") {
        // A write must carry the page's own header, which another site's form cannot send.
        if (req.headers["x-reader"] !== "1") return json(res, 403, { error: "Not from this screen." });
        if (p === "/api/schema") {
          const s = parseSchema(JSON.parse((await body(req, 200_000)).toString("utf8")));
          if (starterSchemas().includes(s.name)) throw new Error(`"${s.name}" is a starter schema's name. Give yours another name.`);
          writeFileSync(join(own, `${s.name}.json`), JSON.stringify(s, null, 2));
          return json(res, 200, { saved: s.name });
        }
        if (p === "/api/read") {
          const s = schemaOf(name), fileName = (url.searchParams.get("name") ?? "file").replace(/[\\/]/g, "-").slice(0, 200);
          const bytes = await body(req, MAX_FILE_MB * 1024 * 1024);
          return json(res, 200, await reader.read({ file: { name: fileName, bytes }, schema: s, sourceKind: url.searchParams.get("source") || null }));
        }
      }
      return json(res, 404, { error: "Nothing here." });
    } catch (e) {
      if (!res.headersSent) json(res, 400, { error: e instanceof SyntaxError ? "That is not whole JSON." : (e as Error)?.message ?? String(e) });
    }
  });
  await new Promise<void>((ok, bad) => { server.once("error", bad); server.listen(port, "127.0.0.1", ok); });
  const at = (server.address() as { port: number }).port;
  if (!opts.quiet) console.log(`Reader is at http://127.0.0.1:${at} (this machine only). Model: ${reader.model}. Process ${process.pid}; stop it with Ctrl-C.`);
  return { port: at, close: () => new Promise<void>((ok) => server.close(() => { reader.close(); ok(); })) };
}
