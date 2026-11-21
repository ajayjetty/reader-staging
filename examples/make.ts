/**
 * THE EXAMPLE FILES, MADE BY CODE. Every company, item and figure here is invented for the demo; none is real data.
 * Files 1 to 4 are the demo: a PDF table (two files of the one template, a month apart), a messy spreadsheet, and a multi-source
 * report with a conflict. Files 5 to 9 are the hard cases: a scan, a half-scanned PDF, merged headings, a CSV that disagrees with
 * the sheet, and an old Excel file.
 * Run: npm run examples
 */
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "files");

export type PriceRow = {
  sku: string;
  description: string;
  category: string;
  pack: string;
  price: string;
  weight: string;
  lead: string;
  stock: string;
};

export const BRINDLEWICK: PriceRow[] = [
  {
    sku: "BW-1001",
    description: "Hex bolt M6 x 30, zinc",
    category: "Fastener",
    pack: "100",
    price: "$0.18",
    weight: "0.9 kg",
    lead: "3 days",
    stock: "Yes",
  },
  {
    sku: "BW-1002",
    description: "Hex bolt M8 x 40, zinc",
    category: "Fastener",
    pack: "100",
    price: "$0.31",
    weight: "1.9 kg",
    lead: "3 days",
    stock: "Yes",
  },
  {
    sku: "BW-1003",
    description: "Hex bolt M10 x 50, stainless",
    category: "Fastener",
    pack: "50",
    price: "$0.42",
    weight: "2.2 lb",
    lead: "5 days",
    stock: "Yes",
  },
  {
    sku: "BW-1004",
    description: "Flat washer M8",
    category: "Fastener",
    pack: "500",
    price: "$0.03",
    weight: "1.1 kg",
    lead: "3 days",
    stock: "Yes",
  },
  {
    sku: "BW-1005",
    description: "Lock nut M8, nylon insert",
    category: "Fastener",
    pack: "200",
    price: "$0.07",
    weight: "1.4 kg",
    lead: "1 week",
    stock: "No",
  },
  {
    sku: "BW-2001",
    description: "Brass elbow 15 mm",
    category: "Fitting",
    pack: "10",
    price: "$2.85",
    weight: "0.6 kg",
    lead: "3 weeks",
    stock: "No",
  },
  {
    sku: "BW-2002",
    description: "Brass tee 15 mm",
    category: "Fitting",
    pack: "10",
    price: "$3.40",
    weight: "0.8 kg",
    lead: "3 weeks",
    stock: "Yes",
  },
  {
    sku: "BW-2003",
    description: "Compression coupling 22 mm",
    category: "Fitting",
    pack: "10",
    price: "Call for quote",
    weight: "1.0 kg",
    lead: "",
    stock: "No",
  },
  {
    sku: "BW-3001",
    description: "Torque wrench 40 to 200 Nm",
    category: "Tool",
    pack: "1",
    price: "$64.00",
    weight: "1.8 kg",
    lead: "10 days",
    stock: "Yes",
  },
  {
    sku: "BW-3002",
    description: "Thread gauge set, metric",
    category: "Tool",
    pack: "1",
    price: "$12.50",
    weight: "",
    lead: "10 days",
    stock: "Yes",
  },
  {
    sku: "BW-9001",
    description: "Assorted shim pack",
    category: "Shims",
    pack: "25",
    price: "$4.10",
    weight: "0.3 kg",
    lead: "3 days",
    stock: "Yes",
  },
];

/** The same supplier's next list, on the same template: one price changed, the rest new items. */
export const BRINDLEWICK_NOV: PriceRow[] = [
  {
    sku: "BW-1001",
    description: "Hex bolt M6 x 30, zinc",
    category: "Fastener",
    pack: "100",
    price: "$0.19",
    weight: "0.9 kg",
    lead: "3 days",
    stock: "Yes",
  },
  {
    sku: "BW-1002",
    description: "Hex bolt M8 x 40, zinc",
    category: "Fastener",
    pack: "100",
    price: "$0.31",
    weight: "1.9 kg",
    lead: "3 days",
    stock: "Yes",
  },
  {
    sku: "BW-1006",
    description: "Wing nut M6",
    category: "Fastener",
    pack: "200",
    price: "$0.09",
    weight: "0.7 kg",
    lead: "4 days",
    stock: "No",
  },
  {
    sku: "BW-2004",
    description: "Copper reducer 22 to 15 mm",
    category: "Fitting",
    pack: "10",
    price: "$1.95",
    weight: "0.4 kg",
    lead: "2 weeks",
    stock: "Yes",
  },
  {
    sku: "BW-2005",
    description: "Copper end cap 15 mm",
    category: "Fitting",
    pack: "20",
    price: "$0.80",
    weight: "0.3 kg",
    lead: "2 weeks",
    stock: "Yes",
  },
  {
    sku: "BW-3003",
    description: "Pipe cutter 3 to 32 mm",
    category: "Tool",
    pack: "1",
    price: "$18.75",
    weight: "0.5 kg",
    lead: "6 days",
    stock: "Yes",
  },
  {
    sku: "BW-3004",
    description: "Deburring tool",
    category: "Tool",
    pack: "1",
    price: "$7.20",
    weight: "0.2 kg",
    lead: "6 days",
    stock: "No",
  },
  {
    sku: "BW-3005",
    description: "Flaring tool kit",
    category: "Tool",
    pack: "1",
    price: "$41.00",
    weight: "1.6 kg",
    lead: "6 days",
    stock: "Yes",
  },
];

const done = (doc: PDFKit.PDFDocument, path: string) =>
  new Promise<void>((ok, bad) => {
    const s = createWriteStream(path);
    s.on("finish", ok);
    s.on("error", bad);
    doc.pipe(s);
    doc.end();
  });

/** LAYOUT 1: a price list as a PDF table, its heading row printed again on every page. */
export async function priceListPdf(
  path: string,
  supplier: string,
  effective: string,
  rows: PriceRow[],
  perPage = 6,
): Promise<void> {
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  const cols: Array<[keyof PriceRow, string, number]> = [
    ["sku", "SKU", 48],
    ["description", "Description", 110],
    ["category", "Category", 290],
    ["pack", "Pack", 350],
    ["price", "Price each (list)", 390],
    ["weight", "Pack weight", 475],
    ["lead", "Lead time", 535],
  ];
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
  doc
    .fontSize(9)
    .text(
      "Compiled 2026-10-15 from quotes by Brindlewick Supply and Pellham-Voss Fittings. Items surveyed: 4.",
      48,
      70,
    );
  const items: Array<{ sku: string; name: string; quotes: Array<[string, string, string]> }> = [
    { sku: "BW-1001", name: "Hex bolt M6 x 30, zinc", quotes: [["Brindlewick Supply", "$0.20 each (list)", "3 days"]] },
    {
      sku: "BW-1003",
      name: "Hex bolt M10 x 50, stainless",
      quotes: [
        ["Brindlewick Supply", "$0.42 each (list)", "5 days"],
        ["Pellham-Voss Fittings", "$0.39 each (net)", "2 weeks"],
      ],
    },
    {
      sku: "BW-2001",
      name: "Brass elbow 15 mm",
      quotes: [
        ["Brindlewick Supply", "$2.85 each (list)", "3 weeks"],
        ["Pellham-Voss Fittings", "$2.85 each (list)", "3 weeks"],
      ],
    },
  ];
  let y = 104;
  for (const it of items) {
    doc.fontSize(10).text(`Item ${it.sku}: ${it.name}`, 48, y, { lineBreak: false });
    y += 15;
    doc.fontSize(9);
    for (const [src, price, lead] of it.quotes) {
      doc.text(`Source: ${src} | Price: ${price} | Lead time: ${lead}`, 64, y, { lineBreak: false });
      y += 13;
    }
    y += 8;
  }
  doc.fontSize(8).text("Price survey, page 1 of 2", 48, 720, { lineBreak: false });
  doc.addPage();
  doc.fontSize(12).text("Addendum: late quote", 48, 48);
  doc.fontSize(9).text("Received after the survey closed, from Pellham-Voss Fittings by phone.", 48, 70);
  doc.text("They can supply the lock nut BW-1005 (M8, nylon insert) at nine cents each, net, packs of 200,", 48, 90, {
    lineBreak: false,
  });
  doc.text("shipping in about a week. No weight was given.", 48, 103, { lineBreak: false });
  doc.fontSize(8).text("Price survey, page 2 of 2", 48, 720, { lineBreak: false });
  await done(doc, path);
}

/** LAYOUT 5: a scan. Pages that are pictures only, with no text layer: grey bars where the lines of a price list would be. */
export async function scannedPdf(path: string, textFirstPage: boolean): Promise<void> {
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  const picture = () => {
    doc.rect(48, 48, 300, 14).fill("#555");
    for (let i = 0; i < 9; i++)
      doc
        .rect(48, 100 + i * 18, 60 + ((i * 37) % 90), 8)
        .fill("#888")
        .rect(170, 100 + i * 18, 200, 8)
        .fill("#999")
        .rect(420, 100 + i * 18, 50, 8)
        .fill("#888");
  };
  if (textFirstPage) {
    doc.fontSize(15).fillColor("#000").text("Brindlewick Supply: Wholesale Price List", 48, 48);
    doc.fontSize(9).text("Effective 2026-09-01. Items listed: 4. Prices in US dollars.", 48, 70);
    doc.fontSize(8).text("SKU Description Category Pack Price each (list) Pack weight Lead time In stock", 48, 100, {
      lineBreak: false,
    });
    doc.text("BW-5001 Eye bolt M8 Fastener 50 $0.55 1.2 kg 3 days Yes", 48, 116, { lineBreak: false });
    doc.text("BW-5002 Eye bolt M10 Fastener 50 $0.78 1.9 kg 3 days Yes", 48, 132, { lineBreak: false });
    doc.addPage();
  }
  picture();
  await done(doc, path);
}

/** LAYOUT 6: a sheet whose headings are two rows deep, with merged cells over groups of columns, and a merged note across the foot. */
export async function mergedSheet(path: string): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("Quote");
  s.addRow(["Pellham-Voss Fittings quotation, valid from 2026-10-20"]);
  s.mergeCells("A1:G1");
  s.addRow(["Item", "", "Pack", "", "Price", "", "Delivery"]);
  s.mergeCells("A2:B2");
  s.mergeCells("C2:D2");
  s.mergeCells("E2:F2");
  s.addRow(["Code", "Name", "Qty", "Weight (kg)", "Each (USD)", "Terms", "Weeks"]);
  s.addRow(["PV-700", "Ball valve 15 mm", 5, 1.1, 6.4, "net", 2]);
  s.addRow(["PV-701", "Ball valve 22 mm", 5, 1.6, 8.9, "net", 2]);
  s.addRow(["PV-702", "Gate valve 28 mm", 2, 2.3, "on request", "net", 4]);
  s.addRow(["PV-703", "Check valve 15 mm", 5, "", 5.15, "list", ""]);
  s.addRow(["Quoted items: 4. Prices hold for 30 days."]);
  s.mergeCells("A8:G8");
  await wb.xlsx.writeFile(path);
}

/** LAYOUT 7: a plain CSV, of the same day and the same kind of source as the stock export, that disagrees with it. */
export function priceUpdateCsv(): string {
  return (
    [
      "sku,description,price_usd_each,terms,as_of",
      "QH-0101,Self-tapping screw 4.2 x 19,0.024,net,2026-10-15",
      "QH-0201,Hose clamp 16 to 27 mm,0.34,net,2026-10-15",
      '"QH-0303","Rivet set, ""assorted""",3.75,net,2026-10-15',
      "QH-0304,Hex key set,,net,2026-10-15",
    ].join("\n") + "\n"
  );
}

/** NOT A LAYOUT: the first bytes of an old Excel file (.xls), enough to be known as one. It is not a workbook and holds no data. */
export const legacyXlsBytes = (): Buffer =>
  Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504)]);

/** Makes each example file that is not there yet (the files carry the time they were made, so one already made is left as it is). */
export async function makeExamples(dir = OUT, force = false): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const made: string[] = [];
  const make = async (name: string, write: (path: string) => Promise<void> | void) => {
    const path = join(dir, name);
    if (force || !existsSync(path)) await write(path);
    made.push(path);
  };
  await make("1-price-list-brindlewick.pdf", (p) => priceListPdf(p, "Brindlewick Supply", "2026-10-01", BRINDLEWICK));
  await make("2-stock-export-quorrin.xlsx", messySheet);
  await make("3-price-survey.pdf", surveyPdf);
  await make("4-price-list-brindlewick-november.pdf", (p) =>
    priceListPdf(p, "Brindlewick Supply", "2026-11-01", BRINDLEWICK_NOV),
  );
  await make("5-scanned-price-list.pdf", (p) => scannedPdf(p, false));
  await make("6-half-scanned-price-list.pdf", (p) => scannedPdf(p, true));
  await make("7-quote-merged-headers.xlsx", mergedSheet);
  await make("8-price-update.csv", (p) => writeFileSync(p, priceUpdateCsv()));
  await make("9-old-excel.xls", (p) => writeFileSync(p, legacyXlsBytes()));
  return made;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  makeExamples(OUT, process.argv.includes("--force")).then((p) => console.log(p.join("\n")));
