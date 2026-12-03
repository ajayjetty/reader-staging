/** A sheet or a CSV as rows of cells, for the cleaner: a workbook's chosen sheet (the first unless named), or a text table. */
import { readFileSync } from "node:fs";
import { rowsOf } from "./rowCells";
import { extOf, textOfBytes, workbookRows } from "./text";

export async function tableOfFile(
  path: string,
  sheet?: string,
): Promise<{ rows: string[][]; sheet: string | null; notes: string[] }> {
  const bytes = readFileSync(path);
  const ext = extOf(path);
  if (ext === "xlsx" || ext === "xlsm") {
    const sheets = await workbookRows(bytes);
    const s = sheet ? sheets.find((x) => x.name === sheet) : sheets[0];
    if (!s)
      throw new Error(`The workbook has no sheet named "${sheet}" (it has ${sheets.map((x) => x.name).join(", ")}).`);
    const rows: string[][] = [];
    for (const r of s.rows) rows[r.n - 1] = r.cells;
    return {
      rows: Array.from(rows, (r) => r ?? []),
      sheet: s.name,
      notes:
        sheets.length > 1 && !sheet
          ? [`the workbook has ${sheets.length} sheets; this is the first. --sheet names another`]
          : [],
    };
  }
  if (!["csv", "tsv", "txt"].includes(ext))
    throw new Error(`The cleaner reads .xlsx, .xlsm, .csv, .tsv and .txt tables, not .${ext || "(no extension)"}.`);
  const { text } = textOfBytes(bytes);
  // The separator: a tab for .tsv; else whichever of , ; | appears most on the first lines (the file's form, not its words).
  const head = text.split("\n").slice(0, 10).join("\n");
  const sep =
    ext === "tsv" ? "\t" : [",", ";", "|", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  return {
    rows: rowsOf(text, sep),
    sheet: null,
    notes: sep === "," ? [] : [`cells are separated by "${sep === "\t" ? "tab" : sep}"`],
  };
}
