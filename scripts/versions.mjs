// PROGRESS BY VERSION. Reads TASKS.md and prints, for each version of VERSIONS.md, how many of its tasks are ticked.
// A tick in a version that is not yet the current one is "early": the code stays, the tick does not count, and the task
// is proved again when its version comes. The current version is the first whose gate has not passed (its git tag is
// not there). STATUS.md's table at the top is this output.
//
//   node scripts/versions.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const VERSIONS = [
  { name: "V1", tag: "v1", from: 1, to: 17, what: "The first real read, honest and safe" },
  { name: "V2", tag: "v2", from: 18, to: 68, what: "Measured accuracy; spreadsheets and PDFs" },
  {
    name: "V3",
    tag: "v3",
    from: 69,
    to: 152,
    what: "A person in the loop; repeated reports; any model; volume; controls",
  },
  { name: "V4", tag: "v4", from: 153, to: 200, what: "Storage, schemas, 1.0" },
];
const tasks = [
  ...readFileSync(join(ROOT, "TASKS.md"), "utf8").matchAll(
    /^- \[(x| )\] \*\*(\d{3})\.\*\*( \(Early: re-verify at V\d\.\))?/gm,
  ),
].map((m) => ({
  n: Number(m[2]),
  done: m[1] === "x",
  early: Boolean(m[3]),
}));
const tags = execFileSync("git", ["tag"], { cwd: ROOT, encoding: "utf8" }).split("\n");
const current = VERSIONS.find((v) => !tags.includes(v.tag)) ?? null;
const problems = [];
console.log("| Version | What it is | Tasks | Ticked and counted | Ticked early (not counted) | Open | Gate |");
console.log("|---|---|---|---|---|---|---|");
for (const v of VERSIONS) {
  const mine = tasks.filter((t) => t.n >= v.from && t.n <= v.to);
  const passed = tags.includes(v.tag);
  const isCurrent = v === current;
  const ticked = mine.filter((t) => t.done);
  // The marks must agree with where the work stands: no early mark in the current or a passed version, and every tick
  // in a later version carries one.
  for (const t of ticked) {
    if ((passed || isCurrent) && t.early)
      problems.push(`task ${t.n} is marked early but ${v.name} is ${passed ? "passed" : "current"}`);
    if (!passed && !isCurrent && !t.early)
      problems.push(`task ${t.n} is ticked in ${v.name}, which has not started, with no "Early" mark`);
  }
  const counted = passed || isCurrent ? ticked.length : 0;
  const early = passed || isCurrent ? 0 : ticked.length;
  console.log(
    `| ${v.name}${isCurrent ? " (current)" : ""} | ${v.what} | ${String(v.from).padStart(3, "0")} to ${String(v.to).padStart(3, "0")} (${mine.length}) | ${counted} | ${early} | ${mine.length - ticked.length} | ${passed ? `passed (tag ${v.tag})` : isCurrent ? "open" : "not started"} |`,
  );
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
