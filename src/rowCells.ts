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
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === delimiter) {
      out.push(cell.trim());
      cell = "";
      atStart = true;
      continue;
    }
    if (ch === '"' && atStart && !cell.trim()) {
      quoted = true;
      cell = "";
      atStart = false;
      continue;
    }
    if (ch !== " " && ch !== "\t") atStart = false;
    cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/**
 * THE LINES OF A CSV, AS ITS ROWS: a line break inside a quoted cell is part of the cell, not the end of the row (RFC 4180).
 * A row is ended by a line break only when no quote is open. A quote opens a cell only at the cell's start, as in splitRow.
 * Each row comes with the number of the line it starts on. Pure.
 */
export function csvLines(text: string, delimiter = ","): Array<{ line: number; text: string }> {
  const out: Array<{ line: number; text: string }> = [];
  let held: string | null = null,
    from = 0;
  const open = (row: string): boolean => {
    let quoted = false,
      atStart = true;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (quoted) {
        if (ch === '"' && row[i + 1] === '"') i++;
        else if (ch === '"') quoted = false;
        continue;
      }
      if (ch === delimiter) {
        atStart = true;
        continue;
      }
      if (ch === '"' && atStart) {
        quoted = true;
        atStart = false;
        continue;
      }
      if (ch !== " " && ch !== "\t") atStart = false;
    }
    return quoted;
  };
  text.split(/\r?\n/).forEach((l, i) => {
    const row: string = held == null ? l : `${held}\n${l}`;
    if (held == null) from = i + 1;
    if (open(row)) {
      held = row;
      return;
    }
    held = null;
    out.push({ line: from, text: row });
  });
  // A quote opened and never closed: the rest is given as it is, never dropped.
  if (held != null) out.push({ line: from, text: held });
  return out;
}

/** The non-empty lines of a file's text (a CSV, a pasted table), each split into its cells. Pure. */
export function rowsOf(text: string, delimiter = ","): string[][] {
  return csvLines(text, delimiter)
    .filter((l) => l.text.trim())
    .map((l) => splitRow(l.text, delimiter));
}

/**
 * THE ONE NUMBER CELL: a cell as a number as exports write one: 1,250 · $1.85 · 12% · -3. A phone number, a range or a
 * word is not one (null). A format parse of the cell, never a reading of words. Pure.
 */
export function cellNumber(cell: string | null | undefined): number | null {
  const raw = String(cell ?? "")
    .replace(/[$\s]/g, "")
    .replace(/%$/, "");
  const bracketed = raw.startsWith("(") && raw.endsWith(")");
  const t = bracketed ? raw.slice(1, -1) : raw;
  const pat = bracketed ? /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/ : /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;
  if (!pat.test(t)) return null;
  const x = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(x)) return null;
  if (x === 0) return 0;
  return bracketed ? -x : x;
}
