/**
 * A WATCHED FOLDER. Files put in a folder are read as they arrive, one at a time, against one schema. A file that was read is
 * moved into `done/` inside the folder; one that could not be read is moved into `failed/` with a note beside it saying why
 * in one sentence. Nothing is deleted, and a file is never read twice from the folder because it is no longer there.
 *
 * HOW EACH FILE IS READ: by the column map given for the folder, when there is one; else by a column map saved for the file's
 * layout (the web screen saves one each time a map reads a file), with no model; else by the model. So a folder of the same
 * supplier's sheets, mapped once, is read with no key and no cost.
 *
 * A file still being copied in is left alone until its size has stopped changing between two looks.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Reader } from "./index";
import { pagesOf } from "./pages";
import type { ReadResult } from "./read";
import type { Schema } from "./schema";
import { extOf, fileText, READABLE } from "./text";

export type WatchOptions = {
  schema: Schema;
  sourceKind?: string | null;
  /** A column map for every file of the folder. */ map?: unknown;
  /** Use a column map saved for a file's layout when there is one (the default). */ savedMaps?: boolean;
  onResult?: (r: WatchResult) => void;
};
export type WatchResult = {
  file: string;
  movedTo: string;
  how: "the folder's column map" | "a column map saved for its layout" | "the model" | "not read";
  result: ReadResult | null;
  said: string;
};

/** A name in a folder that is free: the name itself, or the name with a number, so that nothing already there is written over. */
function freeName(dir: string, name: string): string {
  if (!existsSync(join(dir, name))) return name;
  const dot = name.lastIndexOf(".");
  for (let n = 2; ; n++) {
    const next = dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
    if (!existsSync(join(dir, next))) return next;
  }
}

/** One look at the folder: every file waiting in it is read and moved. `sizes` carries each file's size from the last look. */
export async function watchOnce(
  reader: Reader,
  dir: string,
  opts: WatchOptions,
  sizes: Map<string, number> = new Map(),
): Promise<WatchResult[]> {
  const done = join(dir, "done"),
    failed = join(dir, "failed");
  const out: WatchResult[] = [];
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith(".") && !e.name.startsWith("~$"))
    .map((e) => e.name)
    .sort();
  for (const name of names) {
    const path = join(dir, name);
    // Still arriving? Its size is looked at twice; when a second look is not possible (one pass only), it is taken as it is.
    const size = statSync(path).size;
    if (sizes.has(name) && sizes.get(name) !== size) {
      sizes.set(name, size);
      continue;
    }
    const move = (to: string, r: Omit<WatchResult, "movedTo">): WatchResult => {
      mkdirSync(to, { recursive: true });
      const kept = freeName(to, name);
      renameSync(path, join(to, kept));
      const res = { ...r, movedTo: join(to, kept) };
      out.push(res);
      opts.onResult?.(res);
      return res;
    };
    if (!READABLE.includes(extOf(name))) {
      const said = `"${name}" is a kind of file that is not read (${extOf(name) || "no extension"}).`;
      const r = move(failed, { file: name, how: "not read", result: null, said });
      writeFileSync(`${r.movedTo}.why.txt`, `${said}\n`);
      continue;
    }
    const bytes = readFileSync(path);
    let map = opts.map,
      how: WatchResult["how"] = map != null ? "the folder's column map" : "the model";
    if (map == null && opts.savedMaps !== false) {
      const text = await fileText(name, bytes)
        .then((t) => t.text)
        .catch(() => null);
      const saved = text ? reader.store.savedMap(opts.schema, pagesOf(text)) : null;
      if (saved) {
        map = saved;
        how = "a column map saved for its layout";
      }
    }
    const result = await reader.read({
      file: { name, bytes },
      schema: opts.schema,
      sourceKind: opts.sourceKind ?? null,
      map,
    });
    if (result.status === "failed") {
      const r = move(failed, { file: name, how, result, said: result.message });
      writeFileSync(`${r.movedTo}.why.txt`, `${result.message}\n`);
    } else move(done, { file: name, how, result, said: result.message });
    sizes.delete(name);
  }
  return out;
}

/** The folder watched until the signal says stop: a look every few seconds. A file is read on the look after its size stopped changing. */
export async function watch(
  reader: Reader,
  dir: string,
  opts: WatchOptions & { everyMs?: number; signal: AbortSignal },
): Promise<void> {
  const sizes = new Map<string, number>();
  const settle = async () => {
    // First note every waiting file's size; a file is read only when a later look finds the same size.
    for (const e of readdirSync(dir, { withFileTypes: true }))
      if (e.isFile() && !e.name.startsWith(".") && !sizes.has(e.name)) sizes.set(e.name, -1);
    await watchOnce(reader, dir, opts, sizes);
  };
  while (!opts.signal.aborted) {
    await settle();
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, opts.everyMs ?? 5000);
      opts.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(t);
          ok();
        },
        { once: true },
      );
    });
  }
}
