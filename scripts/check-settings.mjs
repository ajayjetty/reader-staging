// SETTINGS (QUALITY.md check L4). The settings the code reads and the settings .env.example documents are the same list.
// The code reads settings in one file (src/settings.ts; check-boundaries.mjs keeps it so), by env("NAME").
//
//   node scripts/check-settings.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = new Set(
  [...readFileSync(join(ROOT, "src", "settings.ts"), "utf8").matchAll(/\benv\("([A-Z][A-Z0-9_]*)"\)/g)].map(
    (m) => m[1],
  ),
);
const documented = new Set(
  [...readFileSync(join(ROOT, ".env.example"), "utf8").matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]),
);
const problems = [
  ...[...read].filter((n) => !documented.has(n)).map((n) => `${n} is read by the code and is not in .env.example`),
  ...[...documented].filter((n) => !read.has(n)).map((n) => `${n} is in .env.example and the code does not read it`),
];
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Settings agree: ${read.size} settings, each read in src/settings.ts and documented in .env.example.`);
