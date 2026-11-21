/**
 * A MODEL'S ANSWERS, RECORDED AND PLAYED BACK. Recording wraps any model and saves what each call handed back; replay hands
 * the saved answers back with no call, no key and no cost. The eval uses it so that a scorecard made once with a real model
 * can be made again by anyone, and so that a change to the check can be tested against real answers.
 *
 * A recording is filed under the hash of the file's bytes and of the schema, so the same file read against the same schema
 * finds it. It holds whatever the model wrote about the file: record made-up files only if the recordings are to be shared.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

/** Wraps a model: every answer is saved under `dir` as it is given. */
export function recordingModel(inner: Model, dir: string): Model {
  return {
    name: inner.name,
    async sandbox(a) {
      const got = await inner.sandbox(a);
      const at = folder(dir, a.schema, a.file.bytes);
      mkdirSync(at, { recursive: true });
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
export function replayModel(dir: string): Model {
  const none = (what: string) =>
    new Error(
      `There is no recording for ${what} in ${dir}. Record it first with a real model (READER_MODE=record), or read it with a key.`,
    );
  return {
    name: "replay of recorded answers",
    async sandbox(a) {
      const path = join(folder(dir, a.schema, a.file.bytes), "sandbox.json");
      if (!existsSync(path)) throw none(`"${a.file.name}" with the schema ${a.schema.name}`);
      const { files, callMs, capped, usage } = JSON.parse(readFileSync(path, "utf8"));
      return { files, callMs, capped, usage };
    },
    async page(a) {
      const path = pageFile(dir, a.schema, a.fileName, a.pageNo, a.text);
      if (!existsSync(path)) throw none(`page ${a.pageNo} of "${a.fileName}"`);
      return JSON.parse(readFileSync(path, "utf8")).answer;
    },
  };
}
