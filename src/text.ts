/**
 * A FILE AS PLAIN TEXT. A PDF by pdf.js (through pdf-parse), which ends each page with its own line "-- N of M --"; a
 * workbook by exceljs, one line per row, cells tab-separated, each sheet under its own heading; CSV and plain text as they
 * are. Whole text kept, no cuts. There is no OCR here: a PDF with no text layer is said as that.
 */
import { extname } from "node:path";
import { pagesOf, textOfPages } from "./pages";
import type { FormField } from "./pdfwords";

export const extOf = (name: string): string => extname(name).slice(1).toLowerCase();
export const isSpreadsheet = (name: string): boolean => ["xlsx", "xlsm"].includes(extOf(name));
const TEXT_KINDS = ["txt", "md", "csv", "tsv", "json", "log"];
/** The kinds of file that can be read. */
export const READABLE = ["pdf", "xlsx", "xlsm", "docx", ...TEXT_KINDS];

export const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  log: "text/plain",
};

/** A sheet's cells, and what a reader of them should be told about the sheet. */
export type WorkbookRead = {
  sheets: Array<{ name: string; rows: Array<{ n: number; cells: string[] }> }>;
  notes: string[];
};

const letters = (column: number): string => {
  let out = "";
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
};
/** Runs of whole numbers as words: 5, 6, 7, 9 is "5 to 7, 9". Pure. */
const runs = (ns: number[], say: (n: number) => string = String): string => {
  const out: string[] = [];
  for (let i = 0; i < ns.length; i++) {
    let j = i;
    while (ns[j + 1] === ns[j] + 1) j++;
    out.push(j > i ? `${say(ns[i])} to ${say(ns[j])}` : say(ns[i]));
    i = j;
  }
  return out.join(", ");
};

/**
 * A NUMBER AS THE SHEET SHOWS IT, for the number formats that matter most in business files: a percent, a currency sign,
 * thousands separators and fixed decimals. Any other format gives the plain number: a format this does not know is never
 * guessed at. Pure.
 */
export function shownNumber(value: number, numFmt: string | undefined): string {
  const fmt = (numFmt ?? "")
    .split(";")[0]
    .replace(/\[[^\]]*\]/g, "")
    .replace(/"([^"]*)"/g, "$1")
    .replace(/[_*]./g, "")
    .trim();
  if (!fmt || /^general$/i.test(fmt) || /[ymdhsYMDHS]/.test(fmt.replace(/[$€£]/g, "")) || /[eE?/]/.test(fmt))
    return String(value);
  const m = /^([$€£]?)\s*([#0,]*0)(?:\.(0+))?\s*(%?)$/.exec(fmt);
  if (!m) return String(value);
  const [, sign, whole, decimals = "", percent] = m;
  const n = percent ? value * 100 : value;
  const fixed = Math.abs(n).toFixed(decimals.length);
  const [w, d] = fixed.split(".");
  const grouped = whole.includes(",") ? w.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : w;
  return `${n < 0 ? "-" : ""}${sign}${grouped}${d ? `.${d}` : ""}${percent}`;
}

/**
 * A WORKBOOK'S CELLS, SHEET BY SHEET: each row that holds a value, by its own row number, every cell from the first as text
 * (a blank one too, so each cell stays under its heading).
 *
 *   - A cell merged ACROSS columns gives its value once, in its first cell: a heading over a group stays one heading.
 *   - A cell merged DOWN rows gives its value to every row it covers, because the sheet itself says those rows share it
 *     (a category beside its items). Each such merge is named in the notes: it is the sheet's own statement, not a guess.
 *   - A formula gives the result the sheet stored. One with no stored result reads as empty, and is named.
 *   - A number is given as the sheet shows it when its format is a plain one (shownNumber); a date as YYYY-MM-DD.
 *   - Hidden sheets, rows and columns are read like any other, and named: what is hidden is still in the file.
 *   - A number kept in the sheet as text is read as it is, and counted in the notes.
 */
export async function workbookRead(buffer: Buffer): Promise<WorkbookRead> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  const sheets: WorkbookRead["sheets"] = [],
    notes: string[] = [];
  wb.eachSheet((sheet) => {
    const rows: Array<{ n: number; cells: string[] }> = [];
    const hiddenRows: number[] = [],
      noResult: string[] = [],
      formulas: string[] = [],
      asText: string[] = [];
    const carried = new Map<string, number[]>();
    if (sheet.state && sheet.state !== "visible")
      notes.push(`the sheet "${sheet.name}" is hidden in the workbook; it was read like any other`);
    let at = 0;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      const width = Math.max(row.cellCount ?? 0, row.actualCellCount ?? 0);
      for (let c = 1; c <= width; c++) {
        const cell = row.getCell(c);
        const master = cell?.isMerged ? cell.master : cell;
        const covered = !!cell?.isMerged && master !== cell;
        // Merged down: the same column as its first cell, a later row. Merged across: the same row. A block is both; its first column carries down.
        const down = covered && Number(master.col) === c && Number(master.row) < Number(row.number);
        if (down) carried.set(master.address, [...(carried.get(master.address) ?? []), Number(row.number)]);
        const source = covered ? (down ? master : null) : cell;
        const v = source?.value as unknown;
        let text = "";
        if (v === null || v === undefined) text = "";
        else if (v instanceof Date) text = v.toISOString().slice(0, 10);
        else if (typeof v === "number") text = shownNumber(v, source!.numFmt);
        else if (typeof v === "object") {
          const o = v as {
            result?: unknown;
            formula?: string;
            sharedFormula?: string;
            richText?: Array<{ text: string }>;
            text?: unknown;
            error?: unknown;
          };
          if ("formula" in o || "sharedFormula" in o) {
            if (!covered) formulas.push(cell.address);
            if (o.result === undefined || o.result === null) {
              if (!covered) noResult.push(cell.address);
            } else if (o.result instanceof Date) text = o.result.toISOString().slice(0, 10);
            else if (typeof o.result === "number") text = shownNumber(o.result, source!.numFmt);
            else if (typeof o.result === "object") text = String((o.result as { error?: unknown }).error ?? "");
            else text = String(o.result);
          } else if (o.richText) text = o.richText.map((r) => r.text).join("");
          else if ("text" in o) text = String(o.text ?? "");
          else if ("error" in o) text = String(o.error ?? "");
        } else {
          text = String(v);
          if (!covered && typeof v === "string" && /^-?\d[\d,]*(\.\d+)?$/.test(v.trim()) && source!.numFmt !== "@")
            asText.push(cell.address);
        }
        cells.push(text.trim());
      }
      while (cells.length && cells[cells.length - 1] === "") cells.pop();
      if (!cells.some((c) => c !== "")) return;
      const n = Number(row.number) || at + 1;
      if (row.hidden) hiddenRows.push(n);
      rows.push({ n, cells });
      at = n;
    });
    const widest = rows.reduce((w, r) => Math.max(w, r.cells.length), 0);
    const hiddenCols: number[] = [];
    for (let c = 1; c <= widest; c++) if (sheet.getColumn(c).hidden) hiddenCols.push(c);
    const where = `the sheet "${sheet.name}"`;
    if (hiddenRows.length) notes.push(`${where} has hidden rows that were read like any other: ${runs(hiddenRows)}`);
    if (hiddenCols.length)
      notes.push(`${where} has hidden columns that were read like any other: ${runs(hiddenCols, letters)}`);
    for (const [from, to] of carried)
      notes.push(
        `in ${where} the cell ${from} is merged down the rows ${runs(Array.from(new Set(to)))}; its value is given to each of them, as the sheet states`,
      );
    if (formulas.length)
      notes.push(
        `${where} has ${formulas.length} formula cell${formulas.length === 1 ? "" : "s"} (the first is ${formulas[0]}); the result the sheet stored was read, never worked out again`,
      );
    if (noResult.length)
      notes.push(
        `in ${where} ${noResult.length} formula cell${noResult.length === 1 ? " has" : "s have"} no stored result and read${noResult.length === 1 ? "s" : ""} as empty: ${noResult.slice(0, 12).join(", ")}${noResult.length > 12 ? ", and more" : ""}. Open the file in a spreadsheet program and save it again`,
      );
    if (asText.length)
      notes.push(
        `in ${where} ${asText.length} cell${asText.length === 1 ? " holds a number" : "s hold numbers"} kept as text (the first is ${asText[0]}); read as written`,
      );
    sheets.push({ name: sheet.name, rows });
  });
  return { sheets, notes };
}

/** The cells alone (see workbookRead). */
export async function workbookRows(buffer: Buffer): Promise<WorkbookRead["sheets"]> {
  return (await workbookRead(buffer)).sheets;
}

/**
 * A workbook as plain text, each sheet under its own heading and, when there are several, each a page of its own. A blank row stays as an empty line, so line N under a sheet's heading is the sheet's row N and a
 * row number the model reads off the text is the sheet's own.
 */
export async function spreadsheetText(buffer: Buffer): Promise<string> {
  return (await spreadsheetRead(buffer)).text;
}

/** The same, with what a reader should be told about the workbook (workbookRead's notes). */
export async function spreadsheetRead(buffer: Buffer): Promise<{ text: string; notes: string[] }> {
  const out: string[] = [];
  const { sheets, notes } = await workbookRead(buffer);
  for (const sheet of sheets) {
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
  if (out.length > 1)
    return { text: out.map((s, i) => `${s.trimEnd()}\n\n-- ${i + 1} of ${out.length} --`).join("\n\n"), notes };
  return { text: out.join("\n\n").trim(), notes };
}

/**
 * A text file's bytes as text. UTF-8, with its byte-order mark taken off; UTF-16 when the file's first bytes say so; and when
 * the bytes are not sound UTF-8 (a file saved by an older program), Windows-1252, which reads every byte. It says which it took. Pure.
 */
export function textOfBytes(buffer: Buffer): { text: string; readAs: "UTF-8" | "UTF-16" | "Windows-1252" } {
  if (buffer[0] === 0xff && buffer[1] === 0xfe)
    return { text: new TextDecoder("utf-16le").decode(buffer.subarray(2)), readAs: "UTF-16" };
  if (buffer[0] === 0xfe && buffer[1] === 0xff)
    return { text: new TextDecoder("utf-16be").decode(buffer.subarray(2)), readAs: "UTF-16" };
  const from = buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf ? 3 : 0;
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(from)), readAs: "UTF-8" };
  } catch {
    // Not sound UTF-8. The file does not say what it is, so this is a choice, and the caller says it was made.
    return { text: new TextDecoder("windows-1252").decode(buffer.subarray(from)), readAs: "Windows-1252" };
  }
}

function looksLikePlainText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 4096);
  let odd = 0;
  for (const b of head) if (b === 0 || b < 9 || (b > 13 && b < 32)) odd++;
  return head.length > 0 && odd / head.length < 0.01;
}

/** The text of a file, and a PDF's own page count. Throws one plain sentence for a file that cannot be read. */
export async function fileText(
  fileName: string,
  buffer: Buffer,
): Promise<{
  text: string;
  pdfPages: number | null;
  /** What a reader should be told about the file itself (a hidden sheet, a merge, a formula with no result). */ notes?: string[];
}> {
  const ext = extOf(fileName);
  // A NUL character is never text, and a database will not keep one.
  const clean = (t: string) => t.replaceAll("\u0000", "");
  // The first bytes say what a file is, whatever its name: an old Excel file (.xls) is a different file inside.
  const oldOffice = buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if ((oldOffice && ext !== "doc") || ext === "xls")
    throw new Error(
      `"${fileName}" is an older Excel file (.xls), which is not read. Open it and save it as .xlsx or .csv.`,
    );
  if (isSpreadsheet(fileName)) {
    try {
      const got = await spreadsheetRead(buffer);
      return { text: clean(got.text), pdfPages: null, notes: got.notes };
    } catch (e) {
      throw new Error(`"${fileName}" could not be opened as a spreadsheet. Save it again as .xlsx and try again.`, {
        cause: e,
      });
    }
  }
  if (ext === "pdf") {
    // The name says .pdf; the first bytes say what it is. A text file wearing a .pdf name is taken as text.
    const hasPdfHeader = buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
    if (!hasPdfHeader && looksLikePlainText(buffer))
      return { text: clean(buffer.toString("utf8").trim()), pdfPages: null };
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      await parser.destroy?.();
      const pages = Number.isInteger(result.total) && result.total > 0 ? result.total : null;
      const text = clean((result.text || "").replace(/\n{3,}/g, "\n\n").trim());
      // A FILLABLE PDF: what was typed into its fields is not in its text. Each page's fields are added under its text, by the
      // field's own name, so a value typed into a form is read like any printed one. A field left blank says so.
      let fields: FormField[];
      try {
        fields = await (await import("./pdfwords")).pdfFormFields(buffer);
      } catch (e) {
        return {
          text,
          pdfPages: pages,
          notes: [
            `this PDF's form fields could not be looked at (${(e as Error)?.message ?? e}); if it is a form, what was typed into it is not in what was read`,
          ],
        };
      }
      if (!fields.length) return { text, pdfPages: pages };
      const withFields = pagesOf(text).map((p) => {
        const own = fields.filter((f) => f.page === p.pageNo);
        return own.length
          ? {
              ...p,
              text: `${p.text}\n\nForm fields on this page, as filled in:\n${own.map((f) => `${f.name}: ${f.value || "(left blank)"}`).join("\n")}`,
            }
          : p;
      });
      const blank = fields.filter((f) => !f.value).length;
      return {
        text: textOfPages(withFields).trim(),
        pdfPages: pages,
        notes: [
          `this PDF is a form with ${fields.length} field${fields.length === 1 ? "" : "s"}${blank ? `, ${blank} of them left blank` : ""}; what was typed into them was read from the fields themselves`,
        ],
      };
    } catch (e) {
      // A password is not damage: say what it is, and what to do.
      // Known by the name the PDF library gives the error, not by words in its message.
      if ((e as Error)?.name === "PasswordException")
        throw new Error(
          `"${fileName}" is protected by a password, so it cannot be opened. Open it yourself, save a copy with no password, and read that.`,
          { cause: e },
        );
      throw new Error(
        hasPdfHeader
          ? `"${fileName}" could not be read: the PDF seems damaged. Export it again.`
          : `"${fileName}" has a .pdf name but is not a readable PDF.`,
        { cause: e },
      );
    }
  }
  if (ext === "docx") {
    try {
      const { docxText } = await import("./docx");
      const got = await docxText(buffer);
      return { text: clean(got.text), pdfPages: null, notes: got.notes };
    } catch (e) {
      throw new Error(
        `"${fileName}" could not be opened as a Word file. Save it again from Word as .docx, or as a PDF.`,
        { cause: e },
      );
    }
  }
  if (ext === "doc" || (oldOffice && ext !== "xls"))
    throw new Error(`"${fileName}" is an older Word file (.doc), which is not read. Save it as .docx or as a PDF.`);
  if (TEXT_KINDS.includes(ext)) {
    const { text, readAs } = textOfBytes(buffer);
    return {
      text: clean(text.trim()),
      pdfPages: null,
      // A file that is not UTF-8 does not say what it is. Reading it as Windows-1252 is a choice, so it is said.
      ...(readAs === "Windows-1252"
        ? {
            notes: [
              "this file is not UTF-8 and does not say what it is; it was read as Windows-1252. If letters with accents look wrong, save it again as UTF-8",
            ],
          }
        : {}),
    };
  }
  throw new Error(
    `"${fileName}" is a kind of file that is not read (${ext || "no extension"}). Read: ${READABLE.join(", ")}.`,
  );
}
