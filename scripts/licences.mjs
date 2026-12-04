// The licence of every package Reader installs to run (not the ones only used to build the examples or to type-check).
// Prints one line per licence with its packages, and fails when one is not on the list of licences that sit well with MIT.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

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
// What is installed to run, from the lock file (not `npm ls`, which calls a package replaced by an override invalid).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
const dirs = Object.entries(lock.packages)
  // A platform's optional binary differs from machine to machine, so it is left out of the published list.
  .filter(([p, e]) => p.startsWith("node_modules/") && !e.dev && !e.optional)
  .map(([p]) => join(ROOT, p))
  .filter((d) => existsSync(join(d, "package.json")));
const by = new Map();
const parts = new Map();
for (const d of dirs) {
  const p = join(d, "package.json");
  if (!existsSync(p)) continue;
  const j = JSON.parse(readFileSync(p, "utf8"));
  const lic =
    typeof j.license === "string"
      ? j.license
      : (j.license?.type ?? (Array.isArray(j.licenses) ? j.licenses.map((l) => l.type).join(" OR ") : "UNKNOWN"));
  by.set(lic, [...(by.get(lic) ?? []), `${j.name}@${j.version}`]);
  parts.set(`${j.name}@${j.version}`, { j, lic, integrity: lock.packages[relative(ROOT, d)]?.integrity });
}
// Packages whose own metadata states no licence, looked at by hand. Each is listed in KNOWN_ISSUES.md with what was found.
const BY_HAND = new Set();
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
// THE PUBLISHED LIST (QUALITY.md check I2). `--write` makes it; without, a list that no longer matches what is installed fails.
const notices = [
  "# Third-party notices",
  "",
  "Every package Reader installs to run, with the licence it states. Made by `node scripts/licences.mjs --write`.",
  "`buffers` here is Reader's own stand-in (`vendor/buffers-not-used`); the original states no licence and is not installed.",
  "",
  "| Package | Licence |",
  "|---|---|",
  ...[...by]
    .flatMap(([lic, names]) => names.map((n) => [n, lic]))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([n, lic]) => `| ${n} | ${lic} |`),
  "",
].join("\n");
// THE SOFTWARE BILL OF MATERIALS (QUALITY.md check I4): the same packages, in CycloneDX, with the hash the lock file pins each to.
// It carries no date and no serial number, so the same lock file gives the same file. `npm sbom` refuses the stand-in, so it is made here.
const purl = (n) => `pkg:npm/${n.replace(/^@/, "%40")}`;
const licence = (l) =>
  / (OR|AND) /.test(l) ? { expression: l } : { license: l.includes("/") ? { name: l } : { id: l } };
const own = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const sbom =
  JSON.stringify(
    {
      bomFormat: "CycloneDX",
      specVersion: "1.5",
      version: 1,
      metadata: {
        component: {
          type: "application",
          "bom-ref": `${own.name}@${own.version}`,
          name: own.name,
          version: own.version,
          licenses: [licence(own.license)],
        },
      },
      components: [...parts]
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([ref, { j, lic, integrity }]) => ({
          type: "library",
          "bom-ref": ref,
          name: j.name,
          version: j.version,
          // The stand-in is Reader's own and is on no registry: it has no address there and no hash.
          ...(integrity
            ? {
                purl: `${purl(j.name)}@${j.version}`,
                hashes: [
                  { alg: "SHA-512", content: Buffer.from(integrity.replace("sha512-", ""), "base64").toString("hex") },
                ],
              }
            : {}),
          licenses: [licence(lic)],
        })),
    },
    null,
    1,
  ) + "\n";
for (const [name, made] of [
  ["THIRD_PARTY_NOTICES.md", notices],
  ["sbom.cdx.json", sbom],
]) {
  const file = join(ROOT, name);
  if (process.argv.includes("--write")) writeFileSync(file, made);
  else if (!existsSync(file) || readFileSync(file, "utf8") !== made) {
    console.error(`${name} does not match what is installed. Run node scripts/licences.mjs --write.`);
    bad++;
  }
}
process.exit(bad ? 1 : 0);
