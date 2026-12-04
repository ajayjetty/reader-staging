// EVIDENCE FOR EVERY TICKED TASK. Reads TASKS.md and the test files, and writes EVIDENCE.md: for each ticked task, the
// test (or the other proof) that shows it. A ticked task with no evidence makes this fail, and the ship script runs it,
// so a box cannot be ticked on a say-so.
//
//   node scripts/evidence.mjs            write EVIDENCE.md, fail if a ticked task has none
//   node scripts/evidence.mjs "<result>" the same, with the result of the test run just made written at the top
//   node scripts/evidence.mjs --check    only check; write nothing
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Proof that is not a test named after the task: a document, a measurement, a check made by hand. Each says what it is.
// A check made by hand in a browser is named as that: it is weaker than a test, and a reader should know which they have.
const OTHER = {
  "018": ["docs/EVAL.md (the definition); the scorer's own cases are the tests named for task 013"],
  "026": [
    "eval/recordings: the model's answer for each of the 49 documents that are read (the other two are refused before any call)",
    "eval/scorecards/real-claude-opus-5-5-2026-12-04T1919.md, the scorecard of those answers",
  ],
  "045": [
    "test/web.test.ts: the peek, read-by-map and saved-map endpoints",
    "checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)",
  ],
  "050": ["docs/SPREADSHEETS.md, each line of which names its test or scorecard"],
  "054": ["test/web.test.ts: /api/page.png returns a PNG for a PDF on file and refuses anything else"],
  "055": [
    "test/web.test.ts: the source endpoint returns the box and the page's words",
    "checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)",
  ],
  "071": [
    "test/web.test.ts: /api/correct, /api/confirm and /api/undo",
    "checked by hand in a browser at desktop and phone width on 2026-11-21 (not repeatable from this file)",
  ],
  "073": [
    "test/web.test.ts: /api/review lists values kept as words and flagged files, and an item leaves the list once corrected",
    "checked by hand in a browser on 2026-11-21 (not repeatable from this file)",
  ],
  102: [
    "docs/ANALYSIS.md; what it says the series does is what the tests named for tasks 086, 087, 090 and 093 assert",
  ],
};

const tasks = [...readFileSync(join(ROOT, "TASKS.md"), "utf8").matchAll(/^- \[(x| )\] \*\*(\d{3})\.\*\* (.*)$/gm)].map(
  (m) => ({
    done: m[1] === "x",
    id: m[2],
    text: m[3],
  }),
);

// Every test, with the tasks its title names: "task 044", "tasks 002 and 003", "tasks 039 to 043", "tasks 091, 092 and 101".
const tests = [];
for (const file of readdirSync(join(ROOT, "test"))
  .filter((f) => f.endsWith(".test.ts"))
  .sort()) {
  const source = readFileSync(join(ROOT, "test", file), "utf8");
  for (const m of source.matchAll(/^test\(\s*(["'`])((?:\\.|(?!\1).)*)\1/gm)) {
    const title = m[2].replace(/\\(.)/g, "$1");
    const named = /^tasks? ([0-9, andto]+)[:,]/.exec(title)?.[1] ?? "";
    const ids = new Set();
    for (const r of named.matchAll(/(\d{3}) to (\d{3})/g))
      for (let n = +r[1]; n <= +r[2]; n++) ids.add(String(n).padStart(3, "0"));
    for (const n of named.matchAll(/\d{3}/g)) ids.add(n[0]);
    tests.push({ file: `test/${file}`, title, ids });
  }
}

const done = tasks.filter((t) => t.done);
const bare = [];
const lines = [];
for (const t of done) {
  const proof = [
    ...tests.filter((x) => x.ids.has(t.id)).map((x) => `\`${x.file}\`: "${x.title}"`),
    ...(OTHER[t.id] ?? []),
  ];
  if (!proof.length) bare.push(t.id);
  lines.push(
    `### ${t.id}`,
    "",
    t.text.length > 220 ? `${t.text.slice(0, 220)}...` : t.text,
    "",
    ...proof.map((p) => `- ${p}`),
    "",
  );
}

// --check: say whether every ticked task has its evidence, and write nothing (what CI runs).
if (process.argv[2] === "--check") {
  if (bare.length) {
    console.error(`Ticked with no evidence: ${bare.join(", ")}.`);
    process.exit(1);
  }
  console.log(`${done.length} ticked tasks, each with its proof.`);
  process.exit(0);
}
const result = process.argv[2];
const unnamed = tests.filter((x) => !x.ids.size).length;
writeFileSync(
  join(ROOT, "EVIDENCE.md"),
  [
    "# Evidence",
    "",
    "Made by `node scripts/evidence.mjs` from `TASKS.md` and the tests. Do not edit it by hand.",
    "",
    "For every ticked task: the test that proves it, by file and title, or the other proof where there is no such test.",
    'Run them all with `npm test`. A proof that says "checked by hand" was looked at once by a person or an agent and',
    "cannot be re-run from this file; it is weaker than a test and is marked so that nobody takes it for one.",
    "",
    ...(result ? [`**Last full check:** ${result}`, ""] : []),
    `${done.length} of ${tasks.length} tasks are ticked. ${tests.length} tests; ${unnamed} of them guard behaviour that no single task names.`,
    "",
    "What a tick does not mean: that a real model has read anything. No test here calls a model. See `KNOWN_ISSUES.md` item 1.",
    "",
    ...lines,
  ].join("\n"),
);
if (bare.length) {
  console.error(
    `Ticked with no evidence: ${bare.join(", ")}. Name the task in a test's title, or add its proof to OTHER in scripts/evidence.mjs.`,
  );
  process.exit(1);
}
console.log(`EVIDENCE.md: ${done.length} ticked tasks, each with its proof.`);
