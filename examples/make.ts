/**
 * THE EXAMPLE FILES, MADE BY CODE. Every company, item and figure here is invented for the demo; none is real data.
 * Three layouts: a PDF table (two files of the one template, a month apart), a messy spreadsheet, and a multi-source report with a conflict.
 * Run: npm run examples
 */
import { createWriteStream, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "files");

export type PriceRow = { sku: string; description: string; category: string; pack: string; price: string; weight: string; lead: string; stock: string };

export const BRINDLEWICK: PriceRow[] = [
  { sku: "BW-1001", description: "Hex bolt M6 x 30, zinc", category: "Fastener", pack: "100", price: "$0.18", weight: "0.9 kg", lead: "3 days", stock: "Yes" },
  { sku: "BW-1002", description: "Hex bolt M8 x 40, zinc", category: "Fastener", pack: "100", price: "$0.31", weight: "1.9 kg", lead: "3 days", stock: "Yes" },
  { sku: "BW-1003", description: "Hex bolt M10 x 50, stainless", category: "Fastener", pack: "50", price: "$0.42", weight: "2.2 lb", lead: "5 days", stock: "Yes" },
  { sku: "BW-1004", description: "Flat washer M8", category: "Fastener", pack: "500", price: "$0.03", weight: "1.1 kg", lead: "3 days", stock: "Yes" },
  { sku: "BW-1005", description: "Lock nut M8, nylon insert", category: "Fastener", pack: "200", price: "$0.07", weight: "1.4 kg", lead: "1 week", stock: "No" },
  { sku: "BW-2001", description: "Brass elbow 15 mm", category: "Fitting", pack: "10", price: "$2.85", weight: "0.6 kg", lead: "3 weeks", stock: "No" },
  { sku: "BW-2002", description: "Brass tee 15 mm", category: "Fitting", pack: "10", price: "$3.40", weight: "0.8 kg", lead: "3 weeks", stock: "Yes" },
  { sku: "BW-2003", description: "Compression coupling 22 mm", category: "Fitting", pack: "10", price: "Call for quote", weight: "1.0 kg", lead: "", stock: "No" },
  { sku: "BW-3001", description: "Torque wrench 40 to 200 Nm", category: "Tool", pack: "1", price: "$64.00", weight: "1.8 kg", lead: "10 days", stock: "Yes" },
  { sku: "BW-3002", description: "Thread gauge set, metric", category: "Tool", pack: "1", price: "$12.50", weight: "", lead: "10 days", stock: "Yes" },
  { sku: "BW-9001", description: "Assorted shim pack", category: "Shims", pack: "25", price: "$4.10", weight: "0.3 kg", lead: "3 days", stock: "Yes" },
];

/** The same supplier's next list, on the same template: one price changed, the rest new items. */
export const BRINDLEWICK_NOV: PriceRow[] = [
  { sku: "BW-1001", description: "Hex bolt M6 x 30, zinc", category: "Fastener", pack: "100", price: "$0.19", weight: "0.9 kg", lead: "3 days", stock: "Yes" },
  { sku: "BW-1002", description: "Hex bolt M8 x 40, zinc", category: "Fastener", pack: "100", price: "$0.31", weight: "1.9 kg", lead: "3 days", stock: "Yes" },
  { sku: "BW-1006", description: "Wing nut M6", category: "Fastener", pack: "200", price: "$0.09", weight: "0.7 kg", lead: "4 days", stock: "No" },
  { sku: "BW-2004", description: "Copper reducer 22 to 15 mm", category: "Fitting", pack: "10", price: "$1.95", weight: "0.4 kg", lead: "2 weeks", stock: "Yes" },
  { sku: "BW-2005", description: "Copper end cap 15 mm", category: "Fitting", pack: "20", price: "$0.80", weight: "0.3 kg", lead: "2 weeks", stock: "Yes" },
  { sku: "BW-3003", description: "Pipe cutter 3 to 32 mm", category: "Tool", pack: "1", price: "$18.75", weight: "0.5 kg", lead: "6 days", stock: "Yes" },
  { sku: "BW-3004", description: "Deburring tool", category: "Tool", pack: "1", price: "$7.20", weight: "0.2 kg", lead: "6 days", stock: "No" },
  { sku: "BW-3005", description: "Flaring tool kit", category: "Tool", pack: "1", price: "$41.00", weight: "1.6 kg", lead: "6 days", stock: "Yes" },
];

const done = (doc: PDFKit.PDFDocument, path: string) => new Promise<void>((ok, bad) => { const s = createWriteStream(path); s.on("finish", ok); s.on("error", bad); doc.pipe(s); doc.end(); });

/** LAYOUT 1: a price list as a PDF table, its heading row printed again on every page. */
export async function priceListPdf(path: string, supplier: string, effective: string, rows: PriceRow[], perPage = 6): Promise<void> {
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  const cols: Array<[keyof PriceRow, string, number]> = [["sku", "SKU", 48], ["description", "Description", 110], ["category", "Category", 290], ["pack", "Pack", 350], ["price", "Price each (list)", 390], ["weight", "Pack weight", 475], ["lead", "Lead time", 535]];
  const pages = Math.ceil(rows.length / perPage);
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    doc.fontSize(15).text(`${supplier}: Wholesale Price List`, 48, 48);
    doc.fontSize(9).text(`Effective ${effective}. Items listed: ${rows.length}. Prices in US dollars.`, 48, 70);
    let y = 100;
    doc.fontSize(8);
    for (const [, head, x] of cols) doc.text(head, x, y, { lineBreak: false });
    doc.text("In stock", 580 - 20, y, { lineBreak: false });
    y += 16;
    for (const r of rows.slice(p * perPage, (p + 1) * perPage)) {
      for (const [k, , x] of cols) doc.text(r[k] || "-", x, y, { lineBreak: false });
      doc.text(r.stock, 560, y, { lineBreak: false });
      y += 16;
    }
    doc.text(`${supplier} price list, page ${p + 1} of ${pages}`, 48, 720, { lineBreak: false });
  }
  await done(doc, path);
}

/** LAYOUT 2: a messy stock export: title rows, the headings on row 4, section rows, blank rows, counts, words where numbers go. */
export async function messySheet(path: string): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("Stock");
  s.addRow(["Quorrin Hardware", "", "", "", "", "", "", "Stock and net price export"]);
  s.addRow(["As of 10/15/2026", "", "", "", "", "", "", "Internal use"]);
  s.addRow([]);
  s.addRow(["Item No.", "Item", "Qty/Pack", "Net $", "Wt (lbs)", "Ships in", "Avail?", "Notes"]);
  s.addRow(["FASTENERS"]);
  s.addRow(["QH-0101", "Self-tapping screw 4.2 x 19", 500, 0.021, 3.5, "2 days", "Y", "Min order 10 packs"]);
  s.addRow(["QH-0102", "Self-tapping screw 4.8 x 25", 500, 0.026, 4.4, "2 days", "Y", ""]);
  s.addRow(["BW-1005", "Lock nut M8, nylon insert (resold)", 200, 0.085, 3.1, "2 days", "Y", "Resold item"]);
  s.addRow(["QH-0104", "Anchor bolt M12 x 110", 25, "TBD", 9.8, "1 week", "N", "Price under review"]);
  s.addRow(["", "Section count: 4"]);
  s.addRow([]);
  s.addRow(["FITTINGS"]);
  s.addRow(["QH-0201", "Hose clamp 16 to 27 mm", 50, 0.34, 2.0, "2 days", "Y", ""]);
  s.addRow(["QH-0202", "Hose clamp 25 to 40 mm", 50, 0.41, 2.6, "", "Y", "Ships with QH-0201"]);
  s.addRow(["", "Section count: 2"]);
  s.addRow([]);
  s.addRow(["TOOLS"]);
  s.addRow(["QH-0301", "Rivet gun, hand", 1, "$1,204.50", 12, "3 weeks", "N", "Price is per case of 60"]);
  s.addRow(["QH-0302", "Nut driver set, 7 piece", 1, 15.9, 1.3, "2 days", "", ""]);
  s.addRow(["", "Section count: 2"]);
  s.addRow([]);
  s.addRow(["Total items: 8"]);
  const n = wb.addWorksheet("Notes");
  n.addRow(["Prices are net of trade discount."]);
  n.addRow(["Weights are per pack, in pounds."]);
  await wb.xlsx.writeFile(path);
}

/** LAYOUT 3: a survey that gathers two suppliers' quotes, item by item, where the two disagree; an addendum in another form on page 2. */
export async function surveyPdf(path: string): Promise<void> {
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  doc.fontSize(15).text("Fastener and Fitting Price Survey", 48, 48);
  doc.fontSize(9).text("Compiled 2026-10-15 from quotes by Brindlewick Supply and Pellham-Voss Fittings. Items surveyed: 4.", 48, 70);
  const items: Array<{ sku: string; name: string; quotes: Array<[string, string, string]> }> = [
    { sku: "BW-1001", name: "Hex bolt M6 x 30, zinc", quotes: [["Brindlewick Supply", "$0.20 each (list)", "3 days"]] },
    { sku: "BW-1003", name: "Hex bolt M10 x 50, stainless", quotes: [["Brindlewick Supply", "$0.42 each (list)", "5 days"], ["Pellham-Voss Fittings", "$0.39 each (net)", "2 weeks"]] },
    { sku: "BW-2001", name: "Brass elbow 15 mm", quotes: [["Brindlewick Supply", "$2.85 each (list)", "3 weeks"], ["Pellham-Voss Fittings", "$2.85 each (list)", "3 weeks"]] },
  ];
  let y = 104;
  for (const it of items) {
    doc.fontSize(10).text(`Item ${it.sku}: ${it.name}`, 48, y, { lineBreak: false });
    y += 15;
    doc.fontSize(9);
    for (const [src, price, lead] of it.quotes) { doc.text(`Source: ${src} | Price: ${price} | Lead time: ${lead}`, 64, y, { lineBreak: false }); y += 13; }
    y += 8;
  }
  doc.fontSize(8).text("Price survey, page 1 of 2", 48, 720, { lineBreak: false });
  doc.addPage();
  doc.fontSize(12).text("Addendum: late quote", 48, 48);
  doc.fontSize(9).text("Received after the survey closed, from Pellham-Voss Fittings by phone.", 48, 70);
  doc.text("They can supply the lock nut BW-1005 (M8, nylon insert) at nine cents each, net, packs of 200,", 48, 90, { lineBreak: false });
  doc.text("shipping in about a week. No weight was given.", 48, 103, { lineBreak: false });
  doc.fontSize(8).text("Price survey, page 2 of 2", 48, 720, { lineBreak: false });
  await done(doc, path);
}

export async function makeExamples(dir = OUT): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const f = (n: string) => join(dir, n);
  await priceListPdf(f("1-price-list-brindlewick.pdf"), "Brindlewick Supply", "2026-10-01", BRINDLEWICK);
  await messySheet(f("2-stock-export-quorrin.xlsx"));
  await surveyPdf(f("3-price-survey.pdf"));
  await priceListPdf(f("4-price-list-brindlewick-november.pdf"), "Brindlewick Supply", "2026-11-01", BRINDLEWICK_NOV);
  return ["1-price-list-brindlewick.pdf", "2-stock-export-quorrin.xlsx", "3-price-survey.pdf", "4-price-list-brindlewick-november.pdf"].map(f);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) makeExamples().then((p) => console.log(p.join("\n")));
