// The licence of every package Reader installs to run (not the ones only used to build the examples or to type-check).
// Prints one line per licence with its packages, and fails when one is not on the list of licences that sit well with MIT.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OK = new Set([
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "0BSD",
  "BlueOak-1.0.0",
  "Unlicense",
  "CC0-1.0",
  "Python-2.0",
  "MIT-0",
  "Zlib",
  "MIT/X11",
]);
const dirs = execSync("npm ls --omit=dev --all --parseable", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  .split("\n")
  .filter((d) => d.includes("node_modules"));
const by = new Map();
for (const d of dirs) {
  const p = join(d, "package.json");
  if (!existsSync(p)) continue;
  const j = JSON.parse(readFileSync(p, "utf8"));
  const lic =
    typeof j.license === "string"
      ? j.license
      : (j.license?.type ?? (Array.isArray(j.licenses) ? j.licenses.map((l) => l.type).join(" OR ") : "UNKNOWN"));
  by.set(lic, [...(by.get(lic) ?? []), `${j.name}@${j.version}`]);
}
// Packages whose own metadata states no licence, looked at by hand. Each is listed in KNOWN_ISSUES.md with what was found.
const BY_HAND = new Set(["buffers@0.1.1"]);
let bad = 0;
const fits = (lic) =>
  lic
    .replace(/[()]/g, "")
    .split(/ OR /)
    .some((alt) => alt.split(/ AND /).every((x) => OK.has(x.trim())));
for (const [lic, names] of [...by].sort((a, b) => b[1].length - a[1].length)) {
  const byHand = names.every((n) => BY_HAND.has(n));
  const ok = fits(lic) || byHand;
  if (!ok) bad++;
  if (byHand) {
    console.log(`NOTE ${lic}: ${names.join(", ")} states no licence in its metadata; see KNOWN_ISSUES.md`);
    continue;
  }
  console.log(
    `${ok ? "ok  " : "LOOK"} ${lic}: ${names.length} package${names.length === 1 ? "" : "s"}${ok && names.length > 6 ? "" : ` (${names.join(", ")})`}`,
  );
}
console.log(`${dirs.length} packages installed to run.`);
process.exit(bad ? 1 : 0);
