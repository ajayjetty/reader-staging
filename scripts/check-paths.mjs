// THE PATHS A DOCUMENT NAMES EXIST (QUALITY.md check A1). ARCHITECTURE.md, UPGRADING.md and the like are only useful
// while every file they point to is there. This reads each path written in backticks and fails on one that is missing.
//
// It also checks every link between the repository's own Markdown files (see LINKS below).
//
//   node scripts/check-paths.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// QUALITY-AUDIT.md and quality/EVIDENCE.md are left out on purpose: they name files that are missing or gone, which is
// their job.
const DOCS = ["ARCHITECTURE.md", "UPGRADING.md", "CHANGELOG.md", "quality/LIMITS.md"];
// A path: something in backticks with a slash or a known file ending, and nothing that makes it a command or a pattern.
const PATH =
  /`((?:\.?[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:ts|mts|mjs|js|json|md|sql|sh|yml|html|css)|(?:\.?[A-Za-z0-9_-]+\/)+)`/g;
// Paths that are made when Reader runs, or are described rather than pointed to.
const NOT_IN_REPO = new Set(["reader.db", "files/", "maps/", ".reader/", "done/", "failed/"]);

const missing = [];
let seen = 0;
for (const doc of DOCS) {
  const text = readFileSync(join(ROOT, doc), "utf8");
  for (const m of text.matchAll(PATH)) {
    const p = m[1];
    if (NOT_IN_REPO.has(p) || p.includes("<")) continue;
    seen++;
    // A bare file name is looked for at the root and beside the document that names it.
    if (!existsSync(join(ROOT, p)) && !existsSync(join(ROOT, dirname(doc), p)))
      missing.push(`${doc} names \`${p}\`, which is not there`);
  }
}
// LINKS (QUALITY.md check L5, the part that needs no network): every link in every tracked Markdown file that points
// inside this repository points at something that is there. Links to the web are counted and not fetched.
const tracked = execFileSync("git", ["ls-files", "*.md"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
let inside = 0,
  outside = 0;
for (const doc of tracked) {
  const text = readFileSync(join(ROOT, doc), "utf8").replace(/```[\s\S]*?```/g, "");
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:)/.test(target)) {
      outside++;
      continue;
    }
    if (target.startsWith("#")) continue;
    inside++;
    const file = decodeURIComponent(target.split("#")[0]);
    if (!existsSync(join(ROOT, dirname(doc), file))) missing.push(`${doc} links to ${target}, which is not there`);
  }
}
if (missing.length) {
  console.error([...new Set(missing)].join("\n"));
  process.exit(1);
}
console.log(
  `Paths: ${seen} paths named in ${DOCS.length} documents, and ${inside} links inside the repository from ${tracked.length} Markdown files, each of which exists. ${outside} links to the web were not fetched.`,
);
