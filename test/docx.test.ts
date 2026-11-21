import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { docxText } from "../src/docx";
import { openReader, standInModel } from "../src/index";
import { fileText } from "../src/text";
import { PARTS, tmp } from "./helpers";

const p = (inner: string) => `<w:p><w:pPr><w:jc w:val="left"/></w:pPr>${inner}</w:p>`;
const t = (text: string) => `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const row = (...cells: string[]) =>
  `<w:tr>${cells.map((c) => `<w:tc><w:tcPr><w:tcW w:w="100"/></w:tcPr>${p(t(c))}</w:tc>`).join("")}</w:tr>`;

/** A made-up Word file, built by hand: a letter with a table of parts in it, one struck figure and one inserted. */
async function letter(extra: Record<string, string> = {}): Promise<Buffer> {
  const body = [
    p(t("Made-up parts &amp; prices")),
    p(t("Dear buyer, ") + t("here is this month&#8217;s list.")),
    p(""),
    `<w:tbl><w:tblPr/>${row("Code", "What", "Cost")}${row("W-1", "Bolt, zinc", "1.50")}` +
      `<w:tr><w:tc>${p(t("W-2"))}</w:tc><w:tc>${p(t("Nut"))}</w:tc><w:tc>${p(`<w:del w:id="1" w:author="x"><w:r><w:delText>0.40</w:delText></w:r></w:del><w:ins w:id="2" w:author="x">${t("0.45")}</w:ins>`)}</w:tc></w:tr>` +
      `${row("W-3", "Pin", "ask us")}</w:tbl>`,
    p(t("Prices hold") + `<w:r><w:tab/></w:r>` + t("until the end of the month.")),
  ].join("");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  );
  for (const [name, text] of Object.entries(extra)) zip.file(name, text);
  return zip.generateAsync({ type: "nodebuffer" });
}

test("task 066: a Word file's words in order, each table row a line of cells, tracked changes read as accepted and said", async () => {
  const { text, notes } = await docxText(await letter({ "word/header1.xml": "<w:hdr/>" }));
  assert.deepEqual(text.split("\n"), [
    "Made-up parts & prices",
    "Dear buyer, here is this month’s list.",
    "",
    "Code\tWhat\tCost",
    "W-1\tBolt, zinc\t1.50",
    "W-2\tNut\t0.45",
    "W-3\tPin\task us",
    "Prices hold until the end of the month.",
  ]);
  // The struck figure is not in the text; that there were changes is said, with how many.
  assert.ok(!text.includes("0.40"));
  assert.match(
    notes[0],
    /holds tracked changes \(1 insertion, 1 deletion\); it was read as it would be with every change accepted/,
  );
  assert.match(notes[1], /also has header; they were not read/);
  assert.deepEqual((await docxText(await letter())).notes.length, 1);
});

test("task 066: a table in a Word file is read by a column map like a sheet; a broken or old Word file says so in one sentence", async () => {
  const bytes = await letter();
  assert.match((await fileText("letter.docx", bytes)).text, /W-1\tBolt, zinc\t1\.50/);
  const reader = await openReader({ dataDir: tmp(), model: standInModel() });
  const r = await reader.read({
    file: { name: "letter.docx", bytes },
    schema: PARTS,
    map: { schema: "parts", separator: "\t", columns: { sku: "Code", price: "Cost" } },
  });
  assert.equal(r.status, "saved");
  assert.deepEqual(
    r.rows.map((x) => [x.cells.sku.value, x.cells.price.value, x.cells.price.raw]),
    [
      ["W-1", 1.5, "1.50"],
      ["W-2", 0.45, "0.45"],
      ["W-3", null, "ask us"],
    ],
  );
  // The note about tracked changes is the first thing the read says.
  assert.match(r.flags[0], /tracked changes/);
  // The lines of the letter that are not rows are passed over and named, not read.
  assert.ok(r.flags.filter((f) => f.includes("is not a row")).length >= 1);
  const broken = await reader.read({
    file: { name: "broken.docx", bytes: Buffer.from("not a zip at all, just words") },
    schema: PARTS,
  });
  assert.match(
    broken.message,
    /"broken.docx" could not be opened as a Word file\. Save it again from Word as \.docx, or as a PDF/,
  );
  const old = await reader.read({
    file: {
      name: "old.doc",
      bytes: Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]),
    },
    schema: PARTS,
  });
  assert.match(old.message, /"old.doc" is an older Word file \(\.doc\), which is not read/);
  reader.close();
});
