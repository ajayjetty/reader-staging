/**
 * A FILE AS PLAIN TEXT. A PDF by pdf.js (through pdf-parse), which ends each page with its own line "-- N of M --"; a
 * workbook by exceljs, one line per row, cells tab-separated, each sheet under its own heading; CSV and plain text as they
 * are. Whole text kept, no cuts. There is no OCR here: a PDF with no text layer is said as that.
 */
import { extname } from "node:path";

export const extOf = (name: string): string => extname(name).slice(1).toLowerCase();
export const isSpreadsheet = (name: string): boolean => ["xlsx", "xlsm"].includes(extOf(name));
const TEXT_KINDS = ["txt", "md", "csv", "tsv", "json", "log"];
/** The kinds of file that can be read. */
export const READABLE = ["pdf", "xlsx", "xlsm", ...TEXT_KINDS];

export const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  csv: "text/csv", tsv: "text/tab-separated-values", pdf: "application/pdf", txt: "text/plain", md: "text/markdown", json: "application/json", log: "text/plain",
};

/**
 * A WORKBOOK'S CELLS, SHEET BY SHEET: each row that holds a value, by its own row number, every cell from the first as text
 * (a blank one too, so each cell stays under its heading). A merged cell gives its value once, in its first cell.
 */
export async function workbookRows(buffer: Buffer): Promise<Array<{ name: string; rows: Array<{ n: number; cells: string[] }> }>> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  const out: Array<{ name: string; rows: Array<{ n: number; cells: string[] }> }> = [];
  wb.eachSheet((sheet) => {
    const rows: Array<{ n: number; cells: string[] }> = [];
    let at = 0;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      const width = Math.max(row.cellCount ?? 0, row.actualCellCount ?? 0);
      for (let c = 1; c <= width; c++) {
        const at = row.getCell(c);
        // A merged cell prints its value once: in its first cell. The cells it covers are left empty, as on the sheet.
        const v = (at?.isMerged && at.master !== at ? null : at?.value) as unknown;
        let text = "";
        if (v === null || v === undefined) text = "";
        else if (typeof v === "object") {
          // Formulas carry {result}, rich text carries {richText}, dates are Dates.
          const o = v as { result?: unknown; richText?: Array<{ text: string }>; text?: unknown };
          if (v instanceof Date) text = v.toISOString().slice(0, 10);
          else if ("result" in o) text = o.result instanceof Date ? o.result.toISOString().slice(0, 10) : String(o.result ?? "");
          else if (o.richText) text = o.richText.map((r) => r.text).join("");
          else if ("text" in o) text = String(o.text ?? "");
        } else text = String(v);
        cells.push(text.trim());
      }
      while (cells.length && cells[cells.length - 1] === "") cells.pop();
      if (!cells.some((c) => c !== "")) return;
      const n = Number(row.number) || at + 1;
      rows.push({ n, cells });
      at = n;
    });
    out.push({ name: sheet.name, rows });
  });
  return out;
}

/**
 * A workbook as plain text, each sheet under its own heading and, when there are several, each a page of its own. A blank row stays as an empty line, so line N under a sheet's heading is the sheet's row N and a
 * row number the model reads off the text is the sheet's own.
 */
export async function spreadsheetText(buffer: Buffer): Promise<string> {
  const out: string[] = [];
  for (const sheet of await workbookRows(buffer)) {
    const rows: string[] = [];
    let at = 0;
    for (const { n, cells } of sheet.rows) {
      for (let gap = Math.min(n - at - 1, 5000); gap > 0; gap--) rows.push("");
      rows.push(cells.join("\t"));
      at = n;
    }
    if (rows.some((r) => r !== "")) out.push(`# Sheet: ${sheet.name}\n${rows.join("\n")}`);
  }
  // ONE SHEET, ONE PAGE: with more than one sheet, each ends with a page line as a PDF's pages do, so a value from the second
  // sheet says page 2, and the page knows its sheet's name (pages.ts).
  if (out.length > 1) return out.map((s, i) => `${s.trimEnd()}\n\n-- ${i + 1} of ${out.length} --`).join("\n\n");
  return out.join("\n\n").trim();
}

/**
 * A text file's bytes as text. UTF-8, with its byte-order mark taken off; UTF-16 when the file's first bytes say so; and when
 * the bytes are not sound UTF-8 (a file saved by an older program), Windows-1252, which reads every byte. Pure.
 */
export function textOfBytes(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer.subarray(2));
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer.subarray(2));
  const from = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf ? 3 : 0;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(from)); }
  catch { return new TextDecoder("windows-1252").decode(buffer.subarray(from)); }
}

function looksLikePlainText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 4096);
  let odd = 0;
  for (const b of head) if (b === 0 || (b < 9) || (b > 13 && b < 32)) odd++;
  return head.length > 0 && odd / head.length < 0.01;
}

/** The text of a file, and a PDF's own page count. Throws one plain sentence for a file that cannot be read. */
export async function fileText(fileName: string, buffer: Buffer): Promise<{ text: string; pdfPages: number | null }> {
  const ext = extOf(fileName);
  const clean = (t: string) => t.replace(/\u0000/g, "");
  // The first bytes say what a file is, whatever its name: an old Excel file (.xls) is a different file inside.
  const oldOffice = buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (oldOffice || ext === "xls") throw new Error(`"${fileName}" is an older Excel file (.xls), which is not read. Open it and save it as .xlsx or .csv.`);
  if (isSpreadsheet(fileName)) {
    try { return { text: clean(await spreadsheetText(buffer)), pdfPages: null }; }
    catch { throw new Error(`"${fileName}" could not be opened as a spreadsheet. Save it again as .xlsx and try again.`); }
  }
  if (ext === "pdf") {
    // The name says .pdf; the first bytes say what it is. A text file wearing a .pdf name is taken as text.
    const hasPdfHeader = buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
    if (!hasPdfHeader && looksLikePlainText(buffer)) return { text: clean(buffer.toString("utf8").trim()), pdfPages: null };
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      await parser.destroy?.();
      const pages = Number.isInteger(result.total) && result.total > 0 ? result.total : null;
      return { text: clean((result.text || "").replace(/\n{3,}/g, "\n\n").trim()), pdfPages: pages };
    } catch {
      throw new Error(hasPdfHeader ? `"${fileName}" could not be read: the PDF seems damaged. Export it again.` : `"${fileName}" has a .pdf name but is not a readable PDF.`);
    }
  }
  if (TEXT_KINDS.includes(ext)) return { text: clean(textOfBytes(buffer).trim()), pdfPages: null };
  throw new Error(`"${fileName}" is a kind of file that is not read (${ext || "no extension"}). Read: ${READABLE.join(", ")}.`);
}
