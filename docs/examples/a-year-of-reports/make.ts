/**
 * A YEAR OF MONTHLY REPORTS: the files of this worked example, made by code. One made-up supplier sends its price list each
 * month of 2026. Over the year prices drift, one item is added in April, one is dropped after August, one is left off the June
 * list, the July list never arrives, one price is "POA" in March, and in October the supplier changes its layout (other
 * headings, another order, lead times in weeks, a workbook where there was a CSV). Every item and figure is invented.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";

export const HERE = dirname(fileURLToPath(import.meta.url));

/** code, description, pack, the January price, lead time in days */
const ITEMS: Array<[string, string, number, number, number]> = [
  ["YR-01", "Hex bolt M8 x 40, zinc", 100, 0.3, 3],
  ["YR-02", "Flat washer M8", 500, 0.03, 3],
  ["YR-03", "Lock nut M8, nylon insert", 200, 0.07, 7],
  ["YR-04", "Brass elbow 15 mm", 10, 2.85, 14],
  ["YR-05", "Isolating valve 15 mm", 5, 5.6, 14],
  ["YR-06", "Torque wrench 40 to 200 Nm", 1, 64, 7],
  ["YR-07", "Pipe cutter 3 to 32 mm", 1, 18.75, 7],
];

export type Month = {
  month: number;
  date: string;
  file: string | null;
  rows: Array<{ sku: string; description: string; pack: number; price: number | "POA"; days: number }>;
};

/** What the supplier lists each month. Pure: the same every time. */
export function year(): Month[] {
  const out: Month[] = [];
  for (let m = 1; m <= 12; m++) {
    const date = `2026-${String(m).padStart(2, "0")}-01`;
    const rows: Month["rows"] = [];
    ITEMS.forEach(([sku, description, pack, price, days], i) => {
      if (sku === "YR-07" && m < 4) return; // added in April
      if (sku === "YR-05" && m > 8) return; // dropped after August
      if (sku === "YR-03" && m === 6) return; // left off the June list
      // Prices drift a little each month, each item at its own pace; the wrench's price steps up once, in May.
      const drift = 1 + ((i % 3) + 1) * 0.004 * (m - 1),
        step = sku === "YR-06" && m >= 5 ? 1.05 : 1;
      // Lead times lengthen over the summer for the two brass and valve items, and come back.
      const longer = (sku === "YR-04" || sku === "YR-05") && m >= 6 && m <= 8 ? 7 : 0;
      rows.push({
        sku,
        description,
        pack,
        price: sku === "YR-04" && m === 3 ? "POA" : Math.round(price * drift * step * 100) / 100,
        days: days + longer,
      });
    });
    out.push({
      month: m,
      date,
      file: m === 7 ? null : `prices-2026-${String(m).padStart(2, "0")}.${m >= 10 ? "xlsx" : "csv"}`,
      rows,
    });
  }
  return out;
}

/** The column map for the layout used from January to September, and the one for the layout used from October. A person writes two maps for the year. */
export const MAPS = {
  old: {
    schema: "price_list",
    columns: {
      sku: "code",
      description: "item",
      pack_size: "pack",
      unit_price: { heading: "price_usd", unit: "usd_per_each", basis: "list" },
      lead_time: { heading: "lead_days", unit: "days" },
    },
  },
  new: {
    schema: "price_list",
    sheet: "Prices",
    columns: {
      sku: "Item code",
      description: "Description",
      pack_size: "Per pack",
      unit_price: { heading: "List price (USD)", unit: "usd_per_each", basis: "list" },
      lead_time: { heading: "Lead time", unitWords: { week: "weeks", weeks: "weeks" } },
    },
  },
};

export async function makeYear(
  dir = join(HERE, "files"),
  force = false,
): Promise<Array<{ month: Month; path: string | null; map: Record<string, unknown> }>> {
  mkdirSync(dir, { recursive: true });
  const out: Array<{ month: Month; path: string | null; map: Record<string, unknown> }> = [];
  for (const month of year()) {
    if (!month.file) {
      out.push({ month, path: null, map: {} });
      continue;
    }
    const path = join(dir, month.file),
      newLayout = month.month >= 10;
    if (force || !existsSync(path)) {
      if (!newLayout)
        writeFileSync(
          path,
          [
            "code,item,pack,price_usd,lead_days",
            ...month.rows.map((r) => [r.sku, `"${r.description}"`, r.pack, r.price, r.days].join(",")),
          ].join("\n") + "\n",
        );
      else {
        const wb = new ExcelJS.Workbook(),
          s = wb.addWorksheet("Prices");
        s.addRow(["Brindlewick Supply"]);
        s.addRow([`Price list for ${["October", "November", "December"][month.month - 10]}`]);
        s.addRow([]);
        s.addRow(["Description", "Item code", "Per pack", "Lead time", "List price (USD)"]);
        for (const r of month.rows)
          s.addRow([r.description, r.sku, r.pack, `${r.days / 7} ${r.days === 7 ? "week" : "weeks"}`, r.price]);
        await wb.xlsx.writeFile(path);
      }
    }
    // The date is the user's to give: the old layout prints none, and the new one prints the month in words.
    out.push({ month, path, map: { ...(newLayout ? MAPS.new : MAPS.old), reportDate: month.date } });
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  makeYear(undefined, process.argv.includes("--force")).then((x) =>
    console.log(`${x.filter((m) => m.path).length} files made`),
  );
