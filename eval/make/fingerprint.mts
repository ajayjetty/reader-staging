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
import { fingerprintOf, headingKeyOf, pagesOf } from "../../src/pages.ts";
import { fileText } from "../../src/text.ts";
import { makeCase } from "./engine.ts";
import { FAIR } from "./fair.ts";
import { SPECS, TWINS } from "./specs.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const print = async (file: string) => {
  const { text } = await fileText(file, readFileSync(file));
  const pages = pagesOf(text);
  return { fp: fingerprintOf(pages), head: headingKeyOf(pages), pages: pages.length };
};

export async function measure() {
  const golden = loadGolden(join(HERE, "..", "golden"));
  const scratch = mkdtempSync(join(tmpdir(), "reader-twins-"));
  const pairs: Array<{ layout: string; format: string; pages: number; match: boolean; either: boolean }> = [];
  for (let i = 0; i < SPECS.length; i++) {
    const a = await print(golden.find((c) => c.id === SPECS[i].id)!.file),
      b = await print((await makeCase(scratch, TWINS[i], true)).file);
    pairs.push({
      layout: SPECS[i].layout,
      format: SPECS[i].format,
      pages: a.pages,
      match: a.fp === b.fp,
      either: a.fp === b.fp || (a.head != null && a.head === b.head),
    });
  }
  // Collisions: every pair of golden documents of different layouts that can be fingerprinted (a refused file has none).
  const prints: Array<{ id: string; layout: string; fp: string; head: string | null }> = [];
  for (const c of golden) {
    if (c.key.refused) continue;
    const x = await print(c.file);
    prints.push({ id: c.id, layout: c.layout, fp: x.fp, head: x.head });
  }
  const headCollisions: string[] = [];
  const collisions: string[] = [];
  let different = 0;
  for (let i = 0; i < prints.length; i++)
    for (let j = i + 1; j < prints.length; j++) {
      if (prints[i].layout === prints[j].layout) continue;
      different++;
      if (prints[i].fp === prints[j].fp) collisions.push(`${prints[i].id} and ${prints[j].id}`);
      else if (prints[i].head != null && prints[i].head === prints[j].head)
        headCollisions.push(`${prints[i].id} and ${prints[j].id}`);
    }
  // The harder set, made after the rule was fixed.
  const fair: Array<{ id: string; why: string; match: boolean; either: boolean }> = [];
  for (const f of FAIR) {
    const a = await print((await makeCase(scratch, f.a, true)).file),
      b = await print((await makeCase(scratch, f.b, true)).file);
    fair.push({
      id: f.id,
      why: f.why,
      match: a.fp === b.fp,
      either: a.fp === b.fp || (a.head != null && a.head === b.head),
    });
  }
  return { pairs, different, collisions, headCollisions, fair };
}

export function report(m: Awaited<ReturnType<typeof measure>>): string {
  const by = (f: (p: (typeof m.pairs)[number]) => boolean) => {
    const x = m.pairs.filter(f);
    return `${x.filter((p) => p.match).length} of ${x.length}`;
  };
  const formats = Array.from(new Set(m.pairs.map((p) => p.format)));
  return [
    "# The layout fingerprint, measured",
    "",
    "Counted by `npm run measure:fingerprint` over the generated golden layouts and their twins (the same layout with other data and one more row). Every document is made up; real templates will differ, so read these as a floor on the problem, not a forecast.",
    "",
    "## Two files of one layout: do they share a fingerprint?",
    "",
    `**${by(() => true)}** pairs match.`,
    "",
    "| Kind of file | Pairs that match |",
    "|---|---|",
    ...formats.map((f) => `| ${f} | ${by((p) => p.format === f)} |`),
    `| one page | ${by((p) => p.pages === 1)} |`,
    `| two pages or more | ${by((p) => p.pages > 1)} |`,
    "",
    "Layouts whose twin did not match: " +
      (m.pairs
        .filter((p) => !p.match)
        .map((p) => p.layout)
        .join(", ") || "none") +
      ".",
    "",
    "## Two different layouts: do they share a fingerprint?",
    "",
    `**${m.collisions.length} of ${m.different}** pairs of different layouts collide.${m.collisions.length ? ` They are: ${m.collisions.join("; ")}.` : ""}`,
    "",
    "## Before and after, and why not to trust the after too much",
    "",
    "The first count, on 2026-11-21 with the fingerprint as first built (line shapes; for a one-page file its first six lines), was **8 of 30** pairs matching and 2 of 663 colliding. The rule was then rebuilt on the template's own words (lines with no digit, and labels before a colon), which gives the counts above.",
    "",
    "That rebuild was made after looking at the first count, on these same documents. So the count above shows the new rule fits the layouts it was shaped on. It does not show how it does on layouts nobody has made yet. The fair test is a set of layouts made after the rule was fixed; that is still to do.",
    "",
    "## A harder set, made after the rule was fixed",
    "",
    "Ten more pairs (`eval/make/fair.ts`), written on 2026-11-21 after the rule above was settled and not used to change it. Two are plain; eight are built to break the rule the way a real sender's next file would.",
    "",
    `**${m.fair.filter((f) => f.match).length} of ${m.fair.length}** pairs share a fingerprint. That was the count on the day the set was made.`,
    "",
    "| Pair | What differs between the two files | Same fingerprint? | Found by fingerprint or headings? |",
    "|---|---|---|---|",
    ...m.fair.map((f) => `| ${f.id} | ${f.why} | ${f.match ? "yes" : "**no**"} | ${f.either ? "yes" : "**no**"} |`),
    "",
    "## The second key: the row of headings",
    "",
    "After that count, a second and looser key was added for when the fingerprint misses: the row of headings alone (`headingKeyOf` in `src/pages.ts`). A kept parser or a saved column map is looked up by the fingerprint first, then by the headings.",
    "",
    `With both keys, **${m.fair.filter((f) => f.either).length} of ${m.fair.length}** of the harder pairs are found, and ${m.pairs.filter((p) => p.either).length} of ${m.pairs.length} of the first thirty.`,
    "",
    `The looser key also brings together layouts that the fingerprint keeps apart: **${m.headCollisions.length} of ${m.different}** pairs of different golden layouts share a row of headings and no fingerprint${m.headCollisions.length ? ` (${m.headCollisions.join("; ")})` : ""}. Each such pair is two layouts of one table, where a kept parser has a fair chance and is checked like any other.`,
    "",
    "The harder set has now been looked at while changing the lookup, so it too is spent as a fair test. What still misses is said in the table: a PDF's cards and a table of two columns have no row of headings to go by.",
    "",
    "The person who wrote the rule also wrote these, so this is still not an outsider's test. But each miss here is a real kind of file, and each one costs a full first read of a layout Reader has already seen.",
    "",
    "A miss costs a full first read of a layout that was already known. A collision costs one wasted round: the kept parser is run through the same checks and fixed when it fails.",
    "",
  ].join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const m = await measure();
  writeFileSync(join(HERE, "..", "scorecards", "fingerprint.md"), report(m));
  console.log(report(m));
}
