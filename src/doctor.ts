/**
 * THE CHECK BEFORE THE FIRST REAL READ (`reader doctor`). It reads no file and uses no tokens. It says what it could check and,
 * as plainly, what it could not: whether the key may upload files and run code can only be known by a first read.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnv } from "./env";
import { explainModelError } from "./model/errors";
import { PRICES, PRICES_AS_OF } from "./model/prices";
import { DEFAULT_DATA, settings } from "./settings";

export type Check = { name: string; ok: boolean | null; said: string };
/** The two questions asked of the vendor, both free of charge: is this model known to this key, and does the files service answer. */
export type Vendor = { model: (id: string) => Promise<unknown>; files: () => Promise<unknown> };

export async function doctor(opts: { vendor?: Vendor | null; dataDir?: string } = {}): Promise<Check[]> {
  loadEnv();
  const out: Check[] = [];
  const [major, minor] = process.versions.node.split(".").map(Number);
  out.push({
    name: "Node",
    ok: major > 22 || (major === 22 && minor >= 13),
    said: `Node ${process.versions.node} (22.13 or newer is needed)`,
  });
  const dir = resolve(opts.dataDir ?? settings.dataDir() ?? DEFAULT_DATA);
  try {
    mkdirSync(dir, { recursive: true });
    const probe = join(dir, ".doctor");
    writeFileSync(probe, "ok");
    rmSync(probe);
    out.push({ name: "Data folder", ok: true, said: `${dir} can be written` });
  } catch (e) {
    out.push({ name: "Data folder", ok: false, said: `${dir} cannot be written (${(e as Error).message})` });
  }
  const hasKey = settings.hasKey();
  const mode = settings.mode();
  const standIn = mode === "standin" || (!mode && !hasKey);
  const model = settings.model();
  const offline = settings.offline();
  out.push({
    name: "Key",
    ok: hasKey ? true : null,
    said: hasKey
      ? "a key is set (it is not shown)"
      : "no key is set in .env; the stand-in model will read, and it only knows the example files",
  });
  out.push({
    name: "Mode",
    ok: null,
    said: standIn
      ? "the stand-in model reads; nothing leaves this machine"
      : offline
        ? "READER_OFFLINE is set: no model is called and nothing leaves this machine; files are read by column map only"
        : `the real model reads: ${model}`,
  });
  out.push({
    name: "Price on file",
    ok: PRICES[model] ? true : null,
    said: PRICES[model]
      ? `a price for ${model} is on file (as listed ${PRICES_AS_OF}), so reads get a cost estimate`
      : `no price for ${model} is on file, so reads get token counts and no cost estimate`,
  });
  if (!standIn && !offline && opts.vendor !== null) {
    let vendor = opts.vendor;
    if (!vendor) {
      // The vendor is spoken to from one place only, the model folder; it is loaded here only when a key is on file.
      vendor = (await import("./model/anthropic")).vendorQuestions();
    }
    for (const [name, ask, good] of [
      ["Vendor and model", () => vendor!.model(model), `the vendor answers and knows ${model}`],
      ["Files service", () => vendor!.files(), "the vendor's files service answers for this key"],
    ] as const) {
      try {
        await ask();
        out.push({ name, ok: true, said: good });
      } catch (e) {
        out.push({ name, ok: false, said: explainModelError(e).said });
      }
    }
    out.push({
      name: "Code execution",
      ok: null,
      said: "not checked: whether this key may run code in the vendor's sandbox is only known by a first read. Try one example file first (MANUAL_TEST.md part B)",
    });
  }
  return out;
}
