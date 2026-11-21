// NO WORD DECISIONS (QUALITY.md check A4). Code never reads the words of a document, a message or a model's reply to
// decide what something means; the model reads. Pattern matching is for formats only.
//
// This lists every place in src/ that could be such a decision: every regular expression, and every call of includes,
// startsWith, endsWith, match, matchAll, search or indexOf (a test or exec needs a regular expression, which is
// listed where it is made). Each must be in quality/word-decisions.json with
// a kind and a reason a person wrote after reading it. A hit that is not listed fails. A listed entry that no longer
// matches anything fails too, so the list cannot go stale. An entry of kind "decides-meaning" is an admitted breach: it
// fails unless KNOWN_ISSUES.md names it (the line must hold the entry's `issue` words).
//
//   node scripts/check-no-word-decisions.mjs          check
//   node scripts/check-no-word-decisions.mjs --list   print every hit as file<TAB>expression (to write the list from)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CALLS = new Set(["includes", "startsWith", "endsWith", "match", "matchAll", "search", "indexOf"]);
export const KINDS = {
  format: "the shape of a thing, not its meaning: a date, a number, a file extension, markup, a separator, an id",
  membership:
    "is a value one of a fixed list of codes or names held in the code or given by the caller; no document words",
  "own-text": "text Reader itself wrote (its page marks, its sheet headings, its own messages), read back",
  "users-words":
    "words the user gave in a schema or a column map, compared with the file; the code holds no words of its own",
  "stand-in": "the stand-in model: a pretend model that knows the made-up example files only, never on the real path",
  "decides-meaning": "a breach: code decides what a document's words mean. Must be named in KNOWN_ISSUES.md",
};

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|js|mjs)$/.test(n) ? [p] : [];
  });
}

const hits = [];
for (const path of files(join(ROOT, "src")).sort()) {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const file = relative(ROOT, path);
  const add = (node) =>
    hits.push({
      file,
      text: node.getText(source).replace(/\s+/g, " "),
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
    });
  const walk = (node) => {
    if (ts.isRegularExpressionLiteral(node)) add(node);
    else if (ts.isNewExpression(node) && node.expression.getText(source) === "RegExp") add(node);
    else if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      CALLS.has(node.expression.name.text)
    ) {
      // A call whose argument is a regular expression is listed once, by that expression.
      const byRegex = node.arguments.some(ts.isRegularExpressionLiteral);
      if (!byRegex)
        hits.push({
          file,
          text: `${node.expression.getText(source)}(${node.arguments.map((a) => a.getText(source)).join(", ")})`.replace(
            /\s+/g,
            " ",
          ),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        });
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
}

if (process.argv.includes("--list")) {
  for (const h of hits) console.log(`${h.file}\t${h.line}\t${h.text}`);
  process.exit(0);
}

const list = JSON.parse(readFileSync(join(ROOT, "quality", "word-decisions.json"), "utf8"));
const known = readFileSync(join(ROOT, "KNOWN_ISSUES.md"), "utf8");
const problems = [];
const used = new Set();
const counts = {};
for (const h of hits) {
  const entry = (list[h.file] ?? []).find((e) => e.text === h.text);
  if (!entry) {
    problems.push(`${h.file}:${h.line} is not on the reviewed list: ${h.text}`);
    continue;
  }
  used.add(`${h.file}\t${entry.text}`);
  if (!KINDS[entry.kind]) problems.push(`${h.file}:${h.line} has a kind that is not one of the kinds: ${entry.kind}`);
  if (!entry.why || entry.why.length < 12) problems.push(`${h.file}:${h.line} has no reason written: ${h.text}`);
  if (entry.kind === "decides-meaning" && !(entry.issue && known.includes(entry.issue)))
    problems.push(`${h.file}:${h.line} is an admitted breach that KNOWN_ISSUES.md does not name: ${h.text}`);
  counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
}
for (const [file, entries] of Object.entries(list))
  for (const e of entries)
    if (!used.has(`${file}\t${e.text}`))
      problems.push(`${file}: a listed entry matches nothing now (remove it): ${e.text}`);

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(
    `\n${problems.length} problem(s). Read each place, then add it to quality/word-decisions.json with a kind and a reason, or change the code.`,
  );
  process.exit(1);
}
console.log(
  `No word decisions: ${hits.length} places in src/ read text by pattern; each is on the reviewed list. ${Object.entries(
    counts,
  )
    .map(([k, n]) => `${n} ${k}`)
    .join(", ")}.`,
);
