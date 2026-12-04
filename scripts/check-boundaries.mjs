// BOUNDARIES (QUALITY.md checks A2 and A6). One way to do each thing, kept by a check and not by habit.
// Each rule: which files may hold a thing, and the pattern that finds the thing. A hit anywhere else fails.
//
//   node scripts/check-boundaries.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir) =>
  readdirSync(join(ROOT, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.(ts|mts|js|mjs)$/.test(n) ? [p] : [];
  });
const CODE = ["src", "eval", "scripts"].flatMap(walk);
const TESTS = walk("test");

const RULES = [
  {
    rule: "The model vendor is spoken to from one folder: only src/model/ imports the vendor's client.",
    in: CODE,
    find: /["']@anthropic-ai\//,
    allowed: (f) => f.startsWith("src/model/"),
  },
  {
    rule: "The network is reached from one folder: only src/model/ calls out. The web screen answers this machine; src/offline.ts refuses connections.",
    in: CODE.filter((f) => f.startsWith("src/") && !f.startsWith("src/web/")),
    find: /(?:from|import|require)[\s(]*["'](?:node:)?(?:https?|http2|net|tls|dgram|dns)["']|\bfetch\(|\bnew WebSocket\(/,
    allowed: (f) => f.startsWith("src/model/") || f === "src/offline.ts",
  },
  {
    rule: "One place opens the database: only src/store.ts imports node:sqlite.",
    in: CODE,
    find: /["']node:sqlite["']/,
    allowed: (f) => f === "src/store.ts",
  },
  {
    rule: "One write path per table: only the store (src/store.ts and its parts in src/store/) runs SQL; no other file touches the store's connection.",
    in: CODE,
    find: /\.db\b\s*\.|\bstore\.db\b|\.prepare\(/,
    allowed: (f) => f === "src/store.ts" || f.startsWith("src/store/"),
  },
  {
    rule: "A test may look into the database but never write to it: what is stored is put there by the code under test.",
    in: TESTS,
    find: /store\.db\s*\.\s*(exec|prepare\(\s*["'`]\s*(?!SELECT|PRAGMA|EXPLAIN))/,
    allowed: () => false,
  },
  {
    rule: "One place reads settings: only src/settings.ts reads the environment (src/env.ts loads the .env file into it).",
    in: CODE.filter((f) => f.startsWith("src/")),
    find: /process\.env\b/,
    allowed: (f) => f === "src/settings.ts" || f === "src/env.ts",
  },
  {
    rule: "The core does not depend on a reader: a model (the vendor's, the stand-in, a recording) is chosen in src/env.ts only. Other core files may take the stand-in's name or the doctor's two questions, by name.",
    in: CODE.filter((f) => f.startsWith("src/") && !f.startsWith("src/model/")),
    find: /["'](?:\.\/|\.\.\/)+model\/(?:anthropic|standin|recorded)["']/,
    allowed: (f, line) =>
      f === "src/env.ts" ||
      (f === "src/index.ts" && /export \{ standInModel \}/.test(line)) ||
      (f === "src/read.ts" && /import \{ STANDIN_NAME \}/.test(line)) ||
      (f === "src/cli.ts" && /import \{ (standInModel|replayModel) \}/.test(line)) ||
      (f === "src/doctor.ts" && /vendorQuestions\(\)/.test(line)),
  },
  {
    rule: "The web screen is a caller of the library: nothing in the core imports src/web/ (only the command starts it).",
    in: CODE.filter((f) => f.startsWith("src/") && !f.startsWith("src/web/")),
    find: /["']\.\/web\//,
    allowed: (f) => f === "src/cli.ts",
  },
  {
    rule: "The store's parts are reached only through the Store class: nothing outside src/store.ts imports a file of src/store/.",
    in: CODE.filter((f) => f !== "src/store.ts" && !f.startsWith("src/store/")),
    find: /["'](?:\.\/|\.\.\/)+store\/[a-z]+["']/,
    allowed: () => false,
  },
];

const self = relative(ROOT, fileURLToPath(import.meta.url));
const problems = [];
for (const r of RULES)
  for (const f of r.in) {
    if (f === self) continue;
    readFileSync(join(ROOT, f), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (r.find.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line) && !r.allowed(f, line))
          problems.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}\n    breaks: ${r.rule}`);
      });
  }
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} boundary break(s).`);
  process.exit(1);
}
console.log(`Boundaries hold: ${RULES.length} rules over ${CODE.length} code files and ${TESTS.length} test files.`);
