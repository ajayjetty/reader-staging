/**
 * A MODEL'S ANSWERS, RECORDED AND PLAYED BACK. Recording wraps any model and saves what each call handed back; replay hands
 * the saved answers back with no call, no key and no cost. The eval uses it so that a scorecard made once with a real model
 * can be made again by anyone, and so that a change to the check can be tested against real answers.
 *
 * A recording is filed under the hash of the file's bytes and of the schema, so the same file read against the same schema
 * finds it. It holds whatever the model wrote about the file: record made-up files only if the recordings are to be shared.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Model } from "../extract";
import { schemaHash, type Schema } from "../schema";

const folder = (dir: string, schema: Schema, bytes: Buffer) =>
  join(dir, `${createHash("sha256").update(bytes).digest("hex").slice(0, 24)}-${schemaHash(schema)}`);
/** The page call is not given the file's bytes, so a page's answer is filed by the page's own text. */
const pageFile = (dir: string, schema: Schema, fileName: string, pageNo: number, text: string) =>
  join(
    dir,
    "pages",
    `${createHash("sha256")
      .update(`${schemaHash(schema)}\n${fileName}\n${pageNo}\n${text}`)
      .digest("hex")
      .slice(0, 24)}.json`,
  );

function keepEarlier(path: string): void {
  if (!existsSync(path)) return;
  for (let n = 1; ; n++) {
    const to = path.replace(".json", `-earlier-${n}.json`);
    if (existsSync(to)) continue;
    renameSync(path, to);
    return;
  }
}

/** Wraps a model: every answer is saved under `dir` as it is given. */
export function recordingModel(inner: Model, dir: string): Model {
  return {
    name: inner.name,
    async sandbox(a) {
      const got = await inner.sandbox(a);
      const at = folder(dir, a.schema, a.file.bytes);
      mkdirSync(at, { recursive: true });
      // An earlier answer was paid for: it is kept beside the new one, never written over.
      keepEarlier(join(at, "sandbox.json"));
      writeFileSync(
        join(at, "sandbox.json"),
        JSON.stringify({ model: inner.name, file: a.file.name, ...got }, null, 1) + "\n",
      );
      return got;
    },
    async page(a) {
      const got = await inner.page(a);
      mkdirSync(join(dir, "pages"), { recursive: true });
      writeFileSync(
        pageFile(dir, a.schema, a.fileName, a.pageNo, a.text),
        JSON.stringify({ model: inner.name, file: a.fileName, page: a.pageNo, answer: got }, null, 1) + "\n",
      );
      return got;
    },
  };
}

/** A model that only plays back what was recorded under `dir`. A file with no recording says so in one sentence. */
export function replayModel(dir: string): Model & { has: (schema: Schema, bytes: Buffer) => boolean } {
  /** The recording of this file and schema; or the only recording of this file, made against an earlier form of the schema. */
  const find = (schema: Schema, bytes: Buffer): { path: string; older: boolean } | null => {
    const at = folder(dir, schema, bytes);
    if (existsSync(join(at, "sandbox.json"))) return { path: join(at, "sandbox.json"), older: false };
    const sha = createHash("sha256").update(bytes).digest("hex").slice(0, 24);
    const same = existsSync(dir) ? readdirSync(dir).filter((d) => d.split("-")[0] === sha) : [];
    return same.length === 1 ? { path: join(dir, same[0], "sandbox.json"), older: true } : null;
  };
  const none = (what: string) =>
    new Error(
      `There is no recording for ${what} in ${dir}. Record it first with a real model (READER_MODE=record), or read it with a key.`,
    );
  return {
    name: "replay of recorded answers",
    has: (schema, bytes) => find(schema, bytes) != null,
    async sandbox(a) {
      const found = find(a.schema, a.file.bytes);
      if (!found) throw none(`"${a.file.name}" with the schema ${a.schema.name}`);
      const { files, callMs, capped, usage, notes } = JSON.parse(readFileSync(found.path, "utf8"));
      return {
        files,
        callMs,
        capped,
        usage,
        notes: [
          ...(notes ?? []),
          ...(found.older ? ["this answer was recorded against an earlier form of the schema"] : []),
        ],
      };
    },
    async page(a) {
      const path = pageFile(dir, a.schema, a.fileName, a.pageNo, a.text);
      if (!existsSync(path)) throw none(`page ${a.pageNo} of "${a.fileName}"`);
      return JSON.parse(readFileSync(path, "utf8")).answer;
    },
  };
}
