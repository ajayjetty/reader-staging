/**
 * WHERE THE WORDS SIT ON A PDF PAGE, and from that, a box around a value.
 *
 * A PDF gives its text as runs: a few words drawn together at one place. Each run is kept with its place on the page, in the
 * PDF's own points, measured from the top left. A value's box is found from the words that were kept as its raw: the run
 * that holds those words, narrowed to them by how far along the run they are (letters are not all one width, so the box's
 * sides are near, not exact).
 *
 * WHICH OCCURRENCE: "3 days" can be on a page twenty times. The value's row is known by its key (the item's code), so the
 * box is the occurrence on the key's own line; failing that, the first at or below the key's line; failing that, the only
 * one on the page. On a line that prints the words more than once, a run that is exactly the words is taken before words
 * inside a longer run. When none of these settles it, there is NO BOX, and the value says so: a box round the wrong figure
 * is worse than none.
 *
 * No picture of the page is made here. The page can be drawn from its runs (the web screen does): the words where they sit.
 */

export type Run = { text: string; x: number; y: number; w: number; h: number };
export type PageRuns = { pageNo: number; width: number; height: number; runs: Run[] };
export type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** How it was settled: on the key's line, below it, or as the page's only occurrence. */ by:
    "key line" | "below key" | "only one";
};

const round = (n: number) => Math.round(n * 100) / 100;

/** A form field of a fillable PDF: its name, what was typed or ticked in it, and its place. */
export type FormField = {
  page: number;
  name: string;
  kind: "text" | "tick" | "choice";
  value: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

/** One page's form fields from its annotations. A tick box says "ticked" or "not ticked"; a field left blank has an empty value. */
function fieldsOf(annotations: unknown[], pageNo: number, pageHeight: number): FormField[] {
  const out: FormField[] = [];
  for (const a of annotations as Array<{
    subtype?: string;
    fieldType?: string;
    fieldName?: string;
    fieldValue?: unknown;
    checkBox?: boolean;
    radioButton?: boolean;
    rect?: number[];
  }>) {
    if (a.subtype !== "Widget" || !a.fieldName || !a.rect || a.fieldType === "Sig") continue;
    const tick = a.fieldType === "Btn" && (a.checkBox || a.radioButton);
    if (a.fieldType === "Btn" && !tick) continue; // a push button holds nothing
    const given = Array.isArray(a.fieldValue)
      ? a.fieldValue.join(", ")
      : a.fieldValue == null
        ? ""
        : String(a.fieldValue);
    const value = tick ? (given && given !== "Off" ? "ticked" : "not ticked") : given.trim();
    const [x1, y1, x2, y2] = a.rect;
    out.push({
      page: pageNo,
      name: a.fieldName,
      kind: tick ? "tick" : a.fieldType === "Ch" ? "choice" : "text",
      value,
      x: round(Math.min(x1, x2)),
      y: round(pageHeight - Math.max(y1, y2)),
      w: round(Math.abs(x2 - x1)),
      h: round(Math.abs(y2 - y1)),
    });
  }
  return out;
}

/** The form fields of a fillable PDF, page by page. Empty for a PDF with no form. */
export async function pdfFormFields(buffer: Buffer): Promise<FormField[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, verbosity: 0 }).promise;
  const out: FormField[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      out.push(...fieldsOf(await page.getAnnotations(), n, page.getViewport({ scale: 1 }).height));
    }
  } finally {
    await doc.destroy();
  }
  return out;
}

/** Every run of every page, in reading order as the PDF gives them. What is typed into a form field is a run too, at the field's place. */
export async function pdfRuns(buffer: Buffer): Promise<PageRuns[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, verbosity: 0 }).promise;
  const out: PageRuns[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const runs: Run[] = [];
      for (const it of content.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
      }>) {
        if (!it.str || !it.str.trim() || !it.transform) continue;
        // The run's place as the page is SHOWN: the page's own turn (a page stored sideways and marked to be turned) is applied,
        // so a box drawn over a picture of the page lands on the words. The run's four corners are worked out along its own
        // direction, and the box is the upright rectangle that holds them, so sideways text gets a tall box, not a wrong one.
        const m = pdfjs.Util.transform(view.transform, it.transform) as number[];
        const size = Math.hypot(m[2], m[3]) || it.height || 0,
          along = Math.hypot(m[0], m[1]) || 1,
          w = it.width ?? 0;
        const dir = [m[0] / along, m[1] / along],
          up = size ? [m[2] / size, m[3] / size] : [0, -1];
        const xs = [m[4], m[4] + dir[0] * w, m[4] + up[0] * size, m[4] + dir[0] * w + up[0] * size],
          ys = [m[5], m[5] + dir[1] * w, m[5] + up[1] * size, m[5] + dir[1] * w + up[1] * size];
        runs.push({
          text: it.str,
          x: round(Math.min(...xs)),
          y: round(Math.min(...ys)),
          w: round(Math.max(...xs) - Math.min(...xs)),
          h: round(Math.max(...ys) - Math.min(...ys)),
        });
      }
      for (const f of fieldsOf(await page.getAnnotations(), n, view.height))
        if (f.kind !== "tick" && f.value) runs.push({ text: f.value, x: f.x, y: f.y, w: f.w, h: f.h });
      out.push({ pageNo: n, width: round(view.width), height: round(view.height), runs });
    }
  } finally {
    await doc.destroy();
  }
  return out;
}

/** The runs of a page as its lines: runs whose tops are within a third of a letter's height of each other, left to right. Pure. */
export function linesOf(page: PageRuns): Run[][] {
  const lines: Run[][] = [];
  for (const r of [...page.runs].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l[0].y - r.y) <= Math.max(2, r.h / 3));
    if (line) line.push(r);
    else lines.push([r]);
  }
  for (const l of lines) l.sort((a, b) => a.x - b.x);
  return lines;
}

const tidy = (x: string) => x.replace(/\s+/g, " ").trim();

/** Each place the words are printed on a page: within one run, or across the runs of one line. Pure. */
type Found = {
  line: number;
  box: Omit<Box, "by">;
  /** The run is exactly these words: a cell of its own, not words inside a longer run. */ whole: boolean;
};
function occurrences(page: PageRuns, words: string): Found[] {
  const want = tidy(words);
  const out: Found[] = [];
  if (!want) return out;
  linesOf(page).forEach((line, i) => {
    let inRun = false;
    for (const r of line) {
      const text = r.text;
      for (let at = text.indexOf(want); at >= 0; at = text.indexOf(want, at + 1)) {
        // A figure inside a longer figure is not the figure: "0.42" is not printed where "10.425" is.
        const before = text[at - 1] ?? " ",
          after = text[at + want.length] ?? " ";
        if (/[0-9A-Za-z.]/.test(before) && /[0-9.]/.test(want[0])) continue;
        if (/[0-9A-Za-z]/.test(after) && /[0-9]/.test(want[want.length - 1])) continue;
        const per = text.length ? r.w / text.length : 0;
        out.push({
          line: i,
          whole: tidy(text) === want,
          box: { x: round(r.x + at * per), y: r.y, w: round(Math.max(per * want.length, 1)), h: r.h },
        });
        inRun = true;
      }
    }
    if (inRun) return;
    // Across runs: the line's runs joined by a space. The box is from the first run it touches to the last.
    const joined = line.map((r) => tidy(r.text)).join(" ");
    const at = joined.indexOf(want);
    if (at < 0) return;
    let pos = 0;
    const touched = line.filter((r) => {
      const from = pos,
        to = pos + tidy(r.text).length;
      pos = to + 1;
      return to > at && from < at + want.length;
    });
    if (!touched.length) return;
    const x = Math.min(...touched.map((r) => r.x)),
      right = Math.max(...touched.map((r) => r.x + r.w)),
      y = Math.min(...touched.map((r) => r.y));
    out.push({ line: i, whole: false, box: { x, y, w: round(right - x), h: Math.max(...touched.map((r) => r.h)) } });
  });
  return out;
}

/**
 * Of several places on one line, the one to take: a run that is exactly the words (a cell of its own) before words inside a
 * longer run ("50" in its own column, not the 50 in "M10 x 50"); and when that still leaves more than one, none. Pure.
 */
const settle = (found: Found[]): Found | null => {
  if (found.length === 1) return found[0];
  const whole = found.filter((f) => f.whole);
  return whole.length === 1 ? whole[0] : null;
};

/** The box of a value's printed words on its page, settled by the row's key (see the top). Null when it cannot be settled. Pure. */
export function boxOf(page: PageRuns, raw: string, keyRaw?: string | null): Box | null {
  const found = occurrences(page, raw);
  if (!found.length) return null;
  const keyLines = keyRaw && tidy(keyRaw) !== tidy(raw) ? occurrences(page, keyRaw).map((k) => k.line) : [];
  if (keyLines.length) {
    const onLine = found.filter((f) => f.line === keyLines[0]);
    if (onLine.length) {
      const on = settle(onLine);
      return on ? { ...on.box, by: "key line" } : null;
    }
    const next = found.find((f) => f.line > keyLines[0]);
    if (next) {
      const below = settle(found.filter((f) => f.line === next.line));
      return below ? { ...below.box, by: "below key" } : null;
    }
  }
  const only = settle(found);
  return only ? { ...only.box, by: "only one" } : null;
}

/**
 * A PICTURE OF ONE PAGE OF A PDF, as a PNG, made on this machine (pdf.js draws the page; nothing is sent anywhere). It is
 * made when it is asked for and not kept: the original file is the record, and the picture can always be made again.
 */
export async function pagePicture(
  buffer: Buffer,
  pageNo: number,
  width = 1100,
): Promise<{ png: Buffer; width: number; height: number }> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const shot = await parser.getScreenshot({
      partial: [pageNo],
      desiredWidth: Math.max(200, Math.min(2400, Math.round(width))),
      imageDataUrl: false,
    });
    const page = shot.pages.find((p) => p.pageNumber === pageNo) ?? shot.pages[0];
    if (!page) throw new Error(`there is no page ${pageNo}`);
    return { png: Buffer.from(page.data), width: page.width, height: page.height };
  } finally {
    await parser.destroy?.();
  }
}
