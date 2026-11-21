// EVERY CATCH AND EVERY DELETE IS ON A REVIEWED LIST (QUALITY.md checks B5 and K3).
// B5: nothing fails quietly. Each catch in src/ is listed in quality/reviewed.json with what it does with the failure:
//     "rethrows" (with a clearer sentence), "returns-failure" (a typed failure the caller must handle), or "says"
//     (the work goes on and the failure is told to the user in a flag or on the screen), or "quiet" (told to nobody:
//     allowed only with a written reason why nothing the user asked for is lost). An empty catch always fails.
// K3: nothing deletes what a user stored. Each delete in src/ is listed with whose data it removes: "derived" (rebuilt
//     from the readings on file), "temporary" (Reader's own scratch), "erase" (the user asked for it by name), "vendor"
//     (a copy sent to the model vendor, removed after the read).
// A place that is not listed fails; a listed entry that matches nothing fails.
//
//   node scripts/check-reviewed.mjs          check
//   node scripts/check-reviewed.mjs --list   print every place as kind<TAB>file<TAB>line<TAB>text
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KINDS = {
  catches: ["rethrows", "returns-failure", "says", "quiet"],
  deletes: ["derived", "temporary", "erase", "vendor", "not-data"],
};
const files = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|js|mjs)$/.test(n) ? [p] : [];
  });
const short = (s) => s.replace(/\s+/g, " ").slice(0, 110);

const found = [];
for (const path of files(join(ROOT, "src")).sort()) {
  const text = readFileSync(path, "utf8");
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const file = relative(ROOT, path);
  const at = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const walk = (node) => {
    if (ts.isCatchClause(node)) {
      const body = node.block.statements;
      found.push({
        list: "catches",
        file,
        line: at(node),
        text: body.length ? short(body[0].getText(source)) : "",
        empty: !body.length,
      });
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      if (name === "catch")
        found.push({
          list: "catches",
          file,
          line: at(node),
          text: short(node.arguments.map((a) => a.getText(source)).join(", ")),
          empty: false,
        });
      if (name === "delete") found.push({ list: "deletes", file, line: at(node), text: short(node.getText(source)) });
    }
    if (ts.isCallExpression(node) && /^(rmSync|unlinkSync|rmdirSync|rm|unlink)$/.test(node.expression.getText(source)))
      found.push({ list: "deletes", file, line: at(node), text: short(node.getText(source)) });
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) &&
      /\b(DELETE FROM|DROP TABLE|TRUNCATE)\b/i.test(node.getText(source))
    )
      found.push({ list: "deletes", file, line: at(node), text: short(node.getText(source)) });
    ts.forEachChild(node, walk);
  };
  walk(source);
}

if (process.argv.includes("--list")) {
  for (const f of found) console.log(`${f.list}\t${f.file}\t${f.line}\t${f.text}`);
  process.exit(0);
}

const reviewed = JSON.parse(readFileSync(join(ROOT, "quality", "reviewed.json"), "utf8"));
const problems = [];
const used = new Set();
const counts = {};
for (const f of found) {
  if (f.empty) problems.push(`${f.file}:${f.line} is an empty catch: a failure would vanish there`);
  const e = (reviewed[f.list]?.[f.file] ?? []).find((x) => x.text === f.text);
  if (!e) {
    problems.push(`${f.file}:${f.line} is not on the reviewed list of ${f.list}: ${f.text}`);
    continue;
  }
  used.add(`${f.list}\t${f.file}\t${e.text}`);
  if (!KINDS[f.list].includes(e.kind))
    problems.push(`${f.file}:${f.line} has a kind that is not one of ${KINDS[f.list].join(", ")}: ${e.kind}`);
  if (!e.why || e.why.length < 12) problems.push(`${f.file}:${f.line} has no reason written`);
  counts[`${f.list}: ${e.kind}`] = (counts[`${f.list}: ${e.kind}`] ?? 0) + 1;
}
for (const list of Object.keys(KINDS))
  for (const [file, entries] of Object.entries(reviewed[list] ?? {}))
    for (const e of entries)
      if (!used.has(`${list}\t${file}\t${e.text}`))
        problems.push(`${file}: a listed entry of ${list} matches nothing now (remove it): ${e.text}`);
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(
    `\n${problems.length} problem(s). Read each place, then list it in quality/reviewed.json, or change the code.`,
  );
  process.exit(1);
}
console.log(
  `Reviewed: ${found.filter((f) => f.list === "catches").length} catches and ${found.filter((f) => f.list === "deletes").length} deletes in src/, each listed with what it does. ${Object.entries(
    counts,
  )
    .map(([k, n]) => `${n} ${k}`)
    .join("; ")}.`,
);
