/**
 * A LARGE WORKBOOK, MADE (task 046): one sheet of six columns and as many rows as asked, at the path given. A process of its
 * own, so that making it is not in the memory measured when it is read (large.mts).
 *
 *   npx tsx eval/make/largebook.mts <rows> <path.xlsx>
 */
import { writeFileSync } from "node:fs";
import JSZip from "jszip";

const rows = Number(process.argv[2]);
const cell = (ref: string, v: string | number) =>
  typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
const line = (n: number, vs: Array<string | number>) =>
  `<row r="${n}">${vs.map((v, i) => cell(`${"ABCDEF"[i]}${n}`, v)).join("")}</row>`;
const parts = [line(1, ["Code", "What", "Cost", "Pack", "Seen", "Held"])];
// The same rows as the CSV of large.mts, its repeated first row included.
for (let i = 0; i <= rows; i++) {
  const k = i % rows;
  parts.push(
    line(i + 2, [`P-${k}`, `Made-up part ${k}`, ((k * 37) % 10_000) / 100, k % 9, "2026-11-01", k % 2 ? "Y" : "N"]),
  );
}
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const S = "http://schemas.openxmlformats.org";
const zip = new JSZip();
zip.file(
  "[Content_Types].xml",
  `${X}<Types xmlns="${S}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
);
zip.file(
  "_rels/.rels",
  `${X}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
);
zip.file(
  "xl/workbook.xml",
  `${X}<workbook xmlns="${S}/spreadsheetml/2006/main" xmlns:r="${S}/officeDocument/2006/relationships"><sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>`,
);
zip.file(
  "xl/_rels/workbook.xml.rels",
  `${X}<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
);
zip.file(
  "xl/worksheets/sheet1.xml",
  `${X}<worksheet xmlns="${S}/spreadsheetml/2006/main"><sheetData>${parts.join("")}</sheetData></worksheet>`,
);
writeFileSync(process.argv[3], await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
