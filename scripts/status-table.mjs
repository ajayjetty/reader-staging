// Writes the progress-by-version table into STATUS.md, from scripts/versions.mjs, so that the two cannot differ.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const table = execFileSync("node", [join(ROOT, "scripts", "versions.mjs")], { encoding: "utf8" }).trim();
const file = join(ROOT, "STATUS.md");
const text = readFileSync(file, "utf8");
writeFileSync(
  file,
  text.replace(/\| Version \|[\s\S]*?(?=\n\n)/, () => table),
);
