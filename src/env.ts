/**
 * THE ONE PLACE FOR THE BUILDER'S OWN KEY: a file named .env in the folder the tool is run from (see .env.example). It is
 * read here, once, and never written, logged or sent anywhere but to the model's own API. A value already set in the
 * environment wins over the file.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Model } from "./extract";

let loaded = false;
export function loadEnv(path = resolve(".env")): void {
  if (loaded) return;
  loaded = true;
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

/** Which model reads: READER_MODE=standin or anthropic; with none set, the real model when a key is there, else the stand-in. */
export async function pickModel(): Promise<Model> {
  loadEnv();
  const mode = (process.env.READER_MODE || "").toLowerCase();
  if (mode && mode !== "standin" && mode !== "anthropic") throw new Error(`READER_MODE is "${mode}"; it is "standin" or "anthropic".`);
  const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  if (mode === "anthropic" && !hasKey) throw new Error("READER_MODE is anthropic but no key is set. Put ANTHROPIC_API_KEY in .env.");
  if (mode === "standin" || (!mode && !hasKey)) return (await import("./model/standin")).standInModel();
  return (await import("./model/anthropic")).anthropicModel();
}
