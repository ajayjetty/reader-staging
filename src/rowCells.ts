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

/** A text's lines, one at a time, each ended by a line feed (and, for a CSV, the carriage return before it). Pure. */
export function* linesOf(text: string, carriageReturns = false): Generator<string> {
  for (let from = 0; ; ) {
    const at = text.indexOf("\n", from);
    if (at < 0) {
      yield text.slice(from);
      return;
    }
    yield text.slice(from, carriageReturns && at > from && text[at - 1] === "\r" ? at - 1 : at);
    from = at + 1;
  }
}

/**
 * THE LINES OF A CSV, AS ITS ROWS: a line break inside a quoted cell is part of the cell, not the end of the row (RFC 4180).
 * A row is ended by a line break only when no quote is open. A quote opens a cell only at the cell's start, as in splitRow.
 * Each row comes with the number of the line it starts on. One row at a time, each line looked at once. Pure.
 */
export function* csvRows(text: string, delimiter = ","): Generator<{ line: number; text: string }> {
  let held: string[] = [],
    from = 0,
    quoted = false,
    n = 0;
  for (const l of linesOf(text, true)) {
    n++;
    if (!held.length) from = n;
    let atStart = !quoted;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (quoted) {
        if (ch === '"' && l[i + 1] === '"') i++;
        else if (ch === '"') quoted = false;
        continue;
      }
      if (ch === delimiter) atStart = true;
      else if (ch === '"' && atStart) {
        quoted = true;
        atStart = false;
      } else if (ch !== " " && ch !== "\t") atStart = false;
    }
    held.push(l);
    if (quoted) continue;
    yield { line: from, text: held.length === 1 ? l : held.join("\n") };
    held = [];
  }
  // A quote opened and never closed: the rest is given as it is, never dropped.
  if (held.length) yield { line: from, text: held.join("\n") };
}

/** The same, all at once. Pure. */
export const csvLines = (text: string, delimiter = ","): Array<{ line: number; text: string }> =>
  Array.from(csvRows(text, delimiter));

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
  const t = String(cell ?? "")
    .replace(/[$\s]/g, "")
    .replace(/%$/, "");
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t)) return null;
  const x = Number(t.replace(/,/g, ""));
  return Number.isFinite(x) ? x : null;
}
