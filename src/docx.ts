/**
 * A WORD FILE (.docx) AS PLAIN TEXT. A .docx is a zip of XML; its words are in word/document.xml. This reads them in order:
 * each paragraph a line, each table row a line with its cells separated by tabs, so a table in a Word file can be read like a
 * sheet. Nothing is laid out or drawn: there are no pages here (Word decides its pages when it prints), so the whole file is
 * one page.
 *
 * TRACKED CHANGES: the text is read as it would be with every change accepted. Words marked as deleted are left out; words
 * marked as inserted are kept. That a file holds tracked changes is said in a note, with how many, because a figure someone
 * struck out and a figure someone put in are both things a reader of the result should know were in play.
 *
 * Not read: headers and footers, footnotes, text boxes, comments, pictures, and the older .doc format.
 */
import JSZip from "jszip";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (x: string): string =>
  x.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e],
  );

/** Each top-level piece of a tag's kind inside some XML, in order, with nested ones of the same kind kept whole. Pure. */
function pieces(xml: string, tags: string[]): Array<{ tag: string; inner: string }> {
  const out: Array<{ tag: string; inner: string }> = [];
  const open = new RegExp(`<w:(${tags.join("|")})(?=[\\s>/])[^>]*?(/?)>`, "g");
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    const tag = m[1];
    if (m[2] === "/") {
      out.push({ tag, inner: "" });
      continue;
    }
    // Walk to this tag's own close, counting any of the same kind opened inside it.
    const either = new RegExp(`<w:${tag}(?=[\\s>/])[^>]*?(/?)>|</w:${tag}>`, "g");
    either.lastIndex = open.lastIndex;
    let depth = 1,
      end = -1;
    for (let k = either.exec(xml); k; k = either.exec(xml)) {
      if (k[0].startsWith("</")) {
        depth--;
        if (!depth) {
          end = k.index;
          open.lastIndex = either.lastIndex;
          break;
        }
      } else if (k[1] !== "/") depth++;
    }
    if (end < 0) break;
    out.push({ tag, inner: xml.slice(m.index + m[0].length, end) });
  }
  return out;
}

/** A paragraph's words: its text runs, with tabs and line breaks, and with what was struck out left out. Pure. */
function paragraphText(xml: string): string {
  const kept = xml
    .replace(/<w:del(?=[\s>])[^>]*>[\s\S]*?<\/w:del>/g, "")
    .replace(/<w:delText(?=[\s>])[^>]*>[\s\S]*?<\/w:delText>/g, "");
  let out = "";
  const part = /<w:t(?=[\s>])[^>]*>([\s\S]*?)<\/w:t>|<w:tab(?=[\s>/])[^>]*\/?>|<w:(?:br|cr)(?=[\s>/])[^>]*\/?>/g;
  for (let m = part.exec(kept); m; m = part.exec(kept))
    out +=
      m[0].startsWith("<w:t>") || m[0].startsWith("<w:t ") ? unescape(m[1]) : m[0].startsWith("<w:tab") ? " " : " ";
  return out.replace(/[ \u00a0]+/g, " ").trim();
}

/** The body's paragraphs and tables as lines. A table inside a cell is flattened into that cell's words. Pure. */
function linesOf(body: string): string[] {
  const out: string[] = [];
  for (const piece of pieces(body, ["p", "tbl"])) {
    if (piece.tag === "p") {
      out.push(paragraphText(piece.inner));
      continue;
    }
    for (const row of pieces(piece.inner, ["tr"])) {
      const cells = pieces(row.inner, ["tc"]).map((c) =>
        pieces(c.inner, ["p", "tbl"])
          .map((x) => (x.tag === "p" ? paragraphText(x.inner) : linesOf(`<w:tbl>${x.inner}</w:tbl>`).join(" ")))
          .filter(Boolean)
          .join(" "),
      );
      out.push(cells.join("\t"));
    }
  }
  return out;
}

/** The file's text, and what a reader should be told about it. Throws when the bytes are not a Word file. */
export async function docxText(buffer: Buffer): Promise<{ text: string; notes: string[] }> {
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("no word/document.xml inside");
  const xml = await entry.async("string");
  const body = /<w:body(?=[\s>])[^>]*>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? xml;
  const lines = linesOf(body);
  const notes: string[] = [];
  const inserted = (xml.match(/<w:ins(?=[\s>])/g) ?? []).length,
    deleted = (xml.match(/<w:del(?=[\s>])/g) ?? []).length;
  if (inserted || deleted)
    notes.push(
      `this Word file holds tracked changes (${inserted} insertion${inserted === 1 ? "" : "s"}, ${deleted} deletion${deleted === 1 ? "" : "s"}); it was read as it would be with every change accepted: struck words left out, inserted words kept`,
    );
  const more = ["header", "footer", "footnotes", "comments"].filter((n) =>
    Object.keys(zip.files).some((f) => f.startsWith(`word/${n}`) && !f.endsWith(".rels")),
  );
  if (more.length) notes.push(`this Word file also has ${more.join(", ")}; they were not read`);
  // Blank lines are kept as single blanks, so paragraphs stay apart without runs of empty lines.
  return {
    text: lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    notes,
  };
}
