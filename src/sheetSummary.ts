/**
 * A SPREADSHEET, SUMMED UP FROM EVERY ROW, BY CODE: for each sheet, how many rows; each column with how many rows have a
 * value; for a column with few different values, how many rows have each; for a number column, the lowest, the median and
 * the highest. Given to the model beside the file, so its parser's row count is checked against a count nobody guessed. Pure.
 */
import { cellNumber, rowsOf, splitRow } from "./rowCells";

/** A column with this many different values or fewer is counted value by value. */
export const FEW_VALUES = 12;
/** How many of the most common values a column with many is shown with. */
const TOP = 5;

type Sheet = { name: string; rows: string[][] };

/** The sheets of a workbook as text.ts writes them ("# Sheet: name", tab-separated rows). */
function sheetsOfWorkbook(text: string): Sheet[] {
  const out: Sheet[] = [];
  let cur: Sheet | null = null;
  for (const line of text.split("\n")) {
    const head = /^# Sheet: (.*)$/.exec(line);
    if (head) {
      cur = { name: head[1].trim(), rows: [] };
      out.push(cur);
      continue;
    }
    if (!cur || !line.trim() || /^-- \d+ of \d+ --$/.test(line.trim())) continue;
    cur.rows.push(splitRow(line, "\t"));
  }
  return out;
}

/** The sheets of a file, when it is a spreadsheet: a workbook as text, or a CSV. Else null. */
export function sheetsOf(fileName: string, text: string): Sheet[] | null {
  if (/^# Sheet: /m.test(text) && /\.(xlsx|xlsm)$/i.test(fileName)) return sheetsOfWorkbook(text);
  if (/\.csv$/i.test(fileName)) {
    const rows = rowsOf(text);
    return rows.length ? [{ name: fileName, rows }] : null;
  }
  return null;
}

const say = (n: number) =>
  Number.isInteger(n) ? n.toLocaleString("en-US") : (Math.round(n * 100) / 100).toLocaleString("en-US");

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** One column over every row, in a line. */
function columnLines(name: string, values: string[], total: number): string[] {
  const filled = values.filter((v) => v !== "");
  const head = `- ${name || "(no heading)"}: ${say(filled.length)} of ${say(total)} rows have a value`;
  if (!filled.length) return [head];
  const counts = new Map<string, number>();
  for (const v of filled) counts.set(v, (counts.get(v) ?? 0) + 1);
  const nums = filled.map(cellNumber).filter((n): n is number => n != null);
  // Ten digits or more with no fraction is a phone number or a reference, not an amount: no spread.
  const identifiers = nums.length > 0 && nums.every((n) => Number.isInteger(n) && Math.abs(n) >= 1e9);
  if (!identifiers && nums.length >= Math.max(1, filled.length * 0.9) && counts.size > FEW_VALUES)
    return [
      `${head}; numbers from ${say(Math.min(...nums))} to ${say(Math.max(...nums))}, median ${say(median(nums))}`,
    ];
  const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (counts.size <= FEW_VALUES) return [`${head}; ${ranked.map(([v, n]) => `${v}: ${say(n)}`).join(", ")}`];
  return [
    `${head}; ${say(counts.size)} different values, the most common ${ranked
      .slice(0, TOP)
      .map(([v, n]) => `${v} (${say(n)})`)
      .join(", ")}`,
  ];
}

/**
 * The summary of every sheet. The headings are taken as each sheet's first row, and the first rows are shown so that a title
 * row above the real headings is caught by the reader of the summary, never guessed by code. Null when the file is not a
 * spreadsheet or holds no rows.
 */
export function summarizeSheets(fileName: string, text: string): string | null {
  const sheets = sheetsOf(fileName, text)?.filter((s) => s.rows.length) ?? [];
  if (!sheets.length) return null;
  const out: string[] = [`EVERY ROW OF ${fileName}, COUNTED BY CODE:`];
  for (const s of sheets) {
    const [headings, ...rows] = s.rows;
    const width = Math.max(headings.length, ...rows.map((r) => r.length));
    const cells = (r: string[] | undefined) =>
      (r ?? [])
        .filter((x) => String(x ?? "").trim())
        .slice(0, 8)
        .map((x) => `"${String(x).trim().slice(0, 40)}"`)
        .join(", ");
    out.push(
      "",
      `Sheet "${s.name}": ${say(rows.length)} rows under its first row.`,
      `Its first row is ${cells(headings)}; the rows under it begin ${cells(rows[0])}; then ${cells(rows[1])}. If the real headings are on a later row, count from that row.`,
    );
    for (let c = 0; c < width; c++)
      out.push(
        ...columnLines(
          headings[c] ?? "",
          rows.map((r) => r[c] ?? ""),
          rows.length,
        ),
      );
  }
  return out.join("\n");
}
