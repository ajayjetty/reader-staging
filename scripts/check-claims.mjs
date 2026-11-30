// EVERY CLAIM IN THE README HAS A PROOF (QUALITY.md check L1).
// Every bullet, numbered item and paragraph of README.md (outside code blocks and tables) must have a row in quality/CLAIMS.md that starts
// with the same words. A row gives a kind and its proof:
//   test      `test/x.test.ts: "words of the test's title"`  the file must hold a test whose title has those words
//   file      a path that must exist (a scorecard, a worked example, a document)
//   limit     the line states a limit or something Reader does not do; nothing to prove, it is a warning
//   how-to    the line tells the reader what to do or what a setting means; a proof is given where it claims behaviour
//   unproven  the line is about what the real model does, which no run in this repository has shown. The README line
//             itself must say so, or the claim must be reworded; this kind exists so the count is in the open
// Several proofs are separated by " ; ". A bullet with no row fails. A row that matches no bullet fails. A named test
// or file that is not there fails.
//
//   node scripts/check-claims.mjs          check
//   node scripts/check-claims.mjs --list   print every bullet's first words (to write rows from)
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KINDS = ["test", "file", "limit", "how-to", "unproven"];
// Words only: marks of emphasis, code and links are taken off, so a change of formatting is not a change of claim.
const plain = (s) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const bullets = [];
let fenced = false;
readFileSync(join(ROOT, "README.md"), "utf8")
  .split("\n")
  .forEach((line, i) => {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced || /^\s*```/.test(line) || !line.trim() || /^#|^\s*\||^<!--/.test(line)) return;
    // A bullet, a numbered item, or a paragraph of prose: each is a claim that needs a row.
    const m = /^\s*(?:(?:-|\d+\.)\s+|>\s*)?(.*)$/.exec(line);
    bullets.push({ line: i + 1, text: plain(m[1]) });
  });

if (process.argv.includes("--list")) {
  for (const b of bullets) console.log(`${b.line}\t${b.text.slice(0, 60)}`);
  process.exit(0);
}

const rows = [...readFileSync(join(ROOT, "quality", "CLAIMS.md"), "utf8").matchAll(/^\| (.+?) \| (.+?) \| (.*?) \|$/gm)]
  .map((m) => ({ key: plain(m[1]), kind: m[2].trim(), proof: m[3].trim(), used: false }))
  .filter((r) => r.kind !== "Kind" && !/^-+$/.test(r.kind));

const problems = [];
const counts = {};
for (const b of bullets) {
  const row = rows.find((r) => b.text === r.key || (r.key.length >= 12 && b.text.startsWith(r.key)));
  if (!row) {
    problems.push(`README.md:${b.line} has no row in quality/CLAIMS.md: "${b.text.slice(0, 60)}"`);
    continue;
  }
  row.used = true;
  counts[row.kind] = (counts[row.kind] ?? 0) + 1;
}
for (const r of rows) {
  if (!r.used) problems.push(`quality/CLAIMS.md has a row that matches no README bullet now: "${r.key.slice(0, 60)}"`);
  if (!KINDS.includes(r.kind))
    problems.push(`"${r.key.slice(0, 40)}": the kind "${r.kind}" is not one of ${KINDS.join(", ")}`);
  if ((r.kind === "test" || r.kind === "file") && !r.proof)
    problems.push(`"${r.key.slice(0, 40)}": a ${r.kind} row needs its proof`);
  for (const p of r.proof
    .split(" ; ")
    .map((x) => x.trim())
    .filter(Boolean)) {
    const test = /^`(test\/[^`]+\.test\.ts)`: "(.+)"$/.exec(p);
    const file = /^`([^`]+)`$/.exec(p);
    if (test) {
      const path = join(ROOT, test[1]);
      const titles = existsSync(path)
        ? [...readFileSync(path, "utf8").matchAll(/^test\(\s*(["'`])((?:\\.|(?!\1).)*)\1/gm)].map((m) =>
            m[2].replace(/\\(.)/g, "$1"),
          )
        : [];
      if (!titles.some((t) => t.includes(test[2])))
        problems.push(`"${r.key.slice(0, 40)}": no test in ${test[1]} has a title with "${test[2]}"`);
    } else if (file) {
      if (!existsSync(join(ROOT, file[1]))) problems.push(`"${r.key.slice(0, 40)}": the file ${file[1]} is not there`);
    } else
      problems.push(
        `"${r.key.slice(0, 40)}": a proof is neither \`test/file.test.ts\`: "title words" nor \`a/path\`: ${p.slice(0, 60)}`,
      );
  }
}
// The main flows and their outcome tests (QUALITY.md check C3): every test named there must be there.
for (const m of readFileSync(join(ROOT, "quality", "FLOWS.md"), "utf8").matchAll(
  /`(test\/[^`]+\.test\.ts)`: "([^"]+)"/g,
)) {
  const body = existsSync(join(ROOT, m[1])) ? readFileSync(join(ROOT, m[1]), "utf8").replace(/\\(.)/g, "$1") : "";
  if (!body.includes(m[2])) problems.push(`quality/FLOWS.md names a test that is not in ${m[1]}: "${m[2]}"`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s) with the README's claims.`);
  process.exit(1);
}
console.log(
  `Claims: ${bullets.length} bullets and paragraphs in README.md, each with a row in quality/CLAIMS.md. ${KINDS.filter(
    (k) => counts[k],
  )
    .map((k) => `${counts[k]} ${k}`)
    .join(", ")}.`,
);
