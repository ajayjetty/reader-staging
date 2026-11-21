/**
 * THE ONE ROW SPLITTER: every reader of a table's rows splits a line here, so a cell is the same cell everywhere.
 *
 * A format parse of the file's own lines, never a reading of its words: cells are separated by the delimiter; a cell that
 * STARTS with a double quote is quoted, and inside it a delimiter is part of the cell and "" is one quote (RFC 4180). A quote
 * anywhere else is a character of the cell (24' 6" clear stays 24' 6"). Cells are trimmed. Pure.
 */
export function splitRow(line: string, delimiter = ","): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  let atStart = true;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === "\"" && line[i + 1] === "\"") { cell += "\""; i++; }
      else if (ch === "\"") quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === delimiter) { out.push(cell.trim()); cell = ""; atStart = true; continue; }
    if (ch === "\"" && atStart && !cell.trim()) { quoted = true; cell = ""; atStart = false; continue; }
    if (ch !== " " && ch !== "\t") atStart = false;
    cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** The non-empty lines of a file's text (a CSV, a pasted table), each split into its cells. Pure. */
export function rowsOf(text: string, delimiter = ","): string[][] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => splitRow(l, delimiter));
}

/**
 * THE ONE NUMBER CELL: a cell as a number as exports write one: 1,250 · $1.85 · 12% · -3. A phone number, a range or a
 * word is not one (null). A format parse of the cell, never a reading of words. Pure.
 */
export function cellNumber(cell: string | null | undefined): number | null {
  const t = String(cell ?? "").replace(/[$\s]/g, "").replace(/%$/, "");
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t)) return null;
  const x = Number(t.replace(/,/g, ""));
  return Number.isFinite(x) ? x : null;
}
