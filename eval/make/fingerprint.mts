/**
 * THE LAYOUT FINGERPRINT, MEASURED. For each of the thirty generated layouts a twin is made (the same layout, other data, one
 * more row), in a temporary folder. Two questions, counted, not estimated:
 *   match      of the 30 pairs of one layout, how many share a fingerprint (they should)
 *   collision  of the pairs of two different layouts among the golden documents, how many share one (they should not)
 * Writes eval/scorecards/fingerprint.md. Run: npm run measure:fingerprint
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGolden } from "../../src/eval.ts";
import { fingerprintOf, pagesOf } from "../../src/pages.ts";
import { fileText } from "../../src/text.ts";
import { makeCase } from "./engine.ts";
import { SPECS, TWINS } from "./specs.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const print = async (file: string) => { const { text } = await fileText(file, readFileSync(file)); const pages = pagesOf(text); return { fp: fingerprintOf(pages), pages: pages.length }; };

export async function measure() {
  const golden = loadGolden(join(HERE, "..", "golden"));
  const scratch = mkdtempSync(join(tmpdir(), "reader-twins-"));
  const pairs: Array<{ layout: string; format: string; pages: number; match: boolean }> = [];
  for (let i = 0; i < SPECS.length; i++) {
    const a = await print(golden.find((c) => c.id === SPECS[i].id)!.file), b = await print((await makeCase(scratch, TWINS[i], true)).file);
    pairs.push({ layout: SPECS[i].layout, format: SPECS[i].format, pages: a.pages, match: a.fp === b.fp });
  }
  // Collisions: every pair of golden documents of different layouts that can be fingerprinted (a refused file has none).
  const prints: Array<{ id: string; layout: string; fp: string }> = [];
  for (const c of golden) { if (c.key.refused) continue; prints.push({ id: c.id, layout: c.layout, fp: (await print(c.file)).fp }); }
  const collisions: string[] = [];
  let different = 0;
  for (let i = 0; i < prints.length; i++) for (let j = i + 1; j < prints.length; j++) { if (prints[i].layout === prints[j].layout) continue; different++; if (prints[i].fp === prints[j].fp) collisions.push(`${prints[i].id} and ${prints[j].id}`); }
  return { pairs, different, collisions };
}

export function report(m: Awaited<ReturnType<typeof measure>>): string {
  const by = (f: (p: (typeof m.pairs)[number]) => boolean) => { const x = m.pairs.filter(f); return `${x.filter((p) => p.match).length} of ${x.length}`; };
  const formats = Array.from(new Set(m.pairs.map((p) => p.format)));
  return ["# The layout fingerprint, measured", "", "Counted by `npm run measure:fingerprint` over the generated golden layouts and their twins (the same layout with other data and one more row). Every document is made up; real templates will differ, so read these as a floor on the problem, not a forecast.", "",
    "## Two files of one layout: do they share a fingerprint?", "", `**${by(() => true)}** pairs match.`, "", "| Kind of file | Pairs that match |", "|---|---|",
    ...formats.map((f) => `| ${f} | ${by((p) => p.format === f)} |`), `| one page | ${by((p) => p.pages === 1)} |`, `| two pages or more | ${by((p) => p.pages > 1)} |`, "",
    "Layouts whose twin did not match: " + (m.pairs.filter((p) => !p.match).map((p) => p.layout).join(", ") || "none") + ".", "",
    "## Two different layouts: do they share a fingerprint?", "", `**${m.collisions.length} of ${m.different}** pairs of different layouts collide.${m.collisions.length ? ` They are: ${m.collisions.join("; ")}.` : ""}`, "",
    "## Before and after, and why not to trust the after too much", "",
    "The first count, on 2026-11-21 with the fingerprint as first built (line shapes; for a one-page file its first six lines), was **8 of 30** pairs matching and 2 of 663 colliding. The rule was then rebuilt on the template's own words (lines with no digit, and labels before a colon), which gives the counts above.", "",
    "That rebuild was made after looking at the first count, on these same documents. So the count above shows the new rule fits the layouts it was shaped on. It does not show how it does on layouts nobody has made yet. The fair test is a set of layouts made after the rule was fixed; that is still to do.", "",
    "A miss costs a full first read of a layout that was already known. A collision costs one wasted round: the kept parser is run through the same checks and fixed when it fails.", ""].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const m = await measure();
  writeFileSync(join(HERE, "..", "scorecards", "fingerprint.md"), report(m));
  console.log(report(m));
}
