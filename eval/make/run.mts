/** Makes the golden cases from the specs. A document already made is left as it is (it carries the time it was made); --force remakes all. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeCase } from "./engine.ts";
import { SPECS } from "./specs.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "golden");
let bad = 0;
for (const spec of SPECS) {
  const made = await makeCase(ROOT, spec, process.argv.includes("--force"));
  if (made.notFound.length) { bad++; console.log(`${spec.id}: NOT FOUND in the finished file: ${made.notFound.slice(0, 8).join(" | ")}`); }
}
console.log(`${SPECS.length} cases made; ${bad} failed their own check.`);
process.exit(bad ? 1 : 0);
