// THE README'S SCORES (task 034), made from the scorecards' own JSON, the good and the bad. Between the two marks in
// README.md nothing is written by hand.
//
//   node scripts/readme-scores.mjs           write the section
//   node scripts/readme-scores.mjs --check   fail when the section is not what the scorecards say (runs in CI)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CARDS = join(ROOT, "eval", "scorecards");
const SAID = {
  "column-map":
    "Sheets, CSVs and text tables, by a column map. **No model.** Maps made by the generator: the best case",
  "stand-in": "**Not a score of anything:** the stand-in is code that knows these files. It shows the eval runs",
};
SAID["real-claude-opus-5-5"] =
  "**The real model, the paid run of 2026-12-04**, as measured: 19 documents failed or were held, most when the model went silent, and were not read again. [The trace](docs/GOLDEN-RUNS-2026-12.md)";
SAID["real-claude-opus-5-5-2026-12-04T1919"] =
  "**The real model, the paid retest of 2026-12-04**, in which no document failed. Its 13 faults are in three documents. [The trace](docs/GOLDEN-RUNS-2026-12.md)";
SAID["replay-already-seen"] =
  "**Already seen, not a score:** the same answers replayed after fixes made from looking at them";
const rows = readdirSync(CARDS)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => {
    const card = JSON.parse(readFileSync(join(CARDS, f), "utf8"));
    const name = f.replace(/\.json$/, "");
    const t = card.totals;
    const said = SAID[name] ?? `The real model (${card.model}), recorded answers`;
    return `| [${name}](eval/scorecards/${name}.md) | ${said} | ${t.cases} | ${t.right} | ${t.keptRaw} | ${t.wrong} | ${t.missed} | ${t.invented} | ${t.failed} |`;
  });
const section = [
  "<!-- scores:start (made by scripts/readme-scores.mjs; do not edit by hand) -->",
  "",
  "| Scorecard | What read | Documents | Right | Kept as printed | Wrong | Missed | Invented | Failed |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
  "<!-- scores:end -->",
].join("\n");
const file = join(ROOT, "README.md");
const text = readFileSync(file, "utf8");
const at = /<!-- scores:start[\s\S]*<!-- scores:end -->/;
if (!at.test(text)) {
  console.error("README.md has no place for the scores (the scores:start and scores:end marks).");
  process.exit(1);
}
// Table padding is the formatter's business: compare the cells, not the spaces.
const bare = (s) => s.replace(/[ \t]+/g, " ").replace(/-{3,}/g, "---");
if (process.argv.includes("--check")) {
  if (bare(at.exec(text)[0]) !== bare(section)) {
    console.error("README.md's scores are not what eval/scorecards says. Run node scripts/readme-scores.mjs.");
    process.exit(1);
  }
  console.log(`Scores: README.md shows ${rows.length} scorecards, as their JSON has them.`);
} else
  writeFileSync(
    file,
    text.replace(at, () => section),
  );
