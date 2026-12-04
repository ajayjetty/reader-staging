/**
 * COLLECTIONS: the invoices that are overdue on a given day, and a reminder DRAFTED for each customer. Reader sends nothing:
 * there is no code here, or anywhere in Reader, that sends a message. A person reads each draft and sends it themselves.
 *
 * What counts is what is on file: an invoice is overdue when its due day is before the day given, it states an amount still
 * owed, and no day of payment is on file. An invoice whose amount, due day or payment is in dispute between files, or whose
 * amount was printed as words, is not drafted: it is listed for a person to check first. Every figure in a draft is a stored
 * value, with the file it came from. The wording is the plain template below, chosen by how late the oldest invoice is.
 */
import type { Schema } from "./schema";

export type DueRow = Record<string, unknown>;
export type Overdue = {
  invoice: string;
  customer: string;
  email: string | null;
  due: string;
  daysLate: number;
  amount: number;
  unit: string | null;
  printed: string;
  file: string | null;
};
export type Draft = { customer: string; to: string | null; subject: string; body: string; invoices: Overdue[] };
export type CheckFirst = { invoice: string; why: string };

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** The overdue invoices on `asOf`, and those to check before any reminder. Pure. */
export function overdueOn(
  rows: DueRow[],
  asOf: string,
  disputed: Set<string>,
): { overdue: Overdue[]; checkFirst: CheckFirst[] } {
  const overdue: Overdue[] = [],
    checkFirst: CheckFirst[] = [];
  for (const r of rows) {
    const invoice = String(r.invoice_number ?? r._key);
    const due = r.due_date as string | null;
    if (!due || due >= asOf) continue;
    // Files that disagree about what is owed, when it was due or whether it was paid: no reminder until a person settles it,
    // whichever file shows. A reminder for a paid invoice, or none for an unpaid one, is the mistake this prevents.
    if (disputed.has(String(r._key))) {
      checkFirst.push({ invoice, why: "files disagree on this invoice; settle that first" });
      continue;
    }
    if (r.paid_on) continue;
    if (r.amount_due == null) {
      checkFirst.push({
        invoice,
        why:
          r.amount_due__raw && r.amount_due__raw !== "Not stated"
            ? `the amount is printed as "${String(r.amount_due__raw)}", not a figure`
            : "no amount owed is stated",
      });
      continue;
    }
    if ((r.amount_due as number) <= 0) continue;
    overdue.push({
      invoice,
      customer: String(r.customer ?? "(no customer named)"),
      email: (r.customer_email as string | null) ?? null,
      due,
      daysLate: daysBetween(due, asOf),
      amount: r.amount_due as number,
      unit: (r.amount_due__unit as string | null) ?? null,
      printed: String(r.amount_due__raw ?? ""),
      file: (r.amount_due__file as string | null) ?? (r._file as string | null) ?? null,
    });
  }
  return { overdue: overdue.sort((a, b) => b.daysLate - a.daysLate), checkFirst };
}

/** One draft per customer, plain and polite, firmer as the oldest invoice gets later. Never sent. Pure. */
export function drafts(overdue: Overdue[], from: string, asOf: string): Draft[] {
  const by = new Map<string, Overdue[]>();
  for (const o of overdue) by.set(o.customer, [...(by.get(o.customer) ?? []), o]);
  return [...by.entries()].map(([customer, list]) => {
    const oldest = Math.max(...list.map((o) => o.daysLate));
    const totals = new Map<string, number>();
    for (const o of list) totals.set(o.unit ?? "", (totals.get(o.unit ?? "") ?? 0) + o.amount);
    const owed = [...totals].map(([u, n]) => `${n.toFixed(2)}${u ? ` ${u.toUpperCase()}` : ""}`).join(" and ");
    const opening =
      oldest <= 30
        ? "A friendly reminder that the invoice below has passed its due date."
        : oldest <= 60
          ? "The invoices below are now more than 30 days past their due date."
          : "The invoices below are more than 60 days past due, and we need to settle them.";
    const lines = list.map(
      (o) =>
        `- ${o.invoice}: ${o.amount.toFixed(2)}${o.unit ? ` ${o.unit.toUpperCase()}` : ""}, due ${o.due} (${o.daysLate} days ago)`,
    );
    return {
      customer,
      to: list.find((o) => o.email)?.email ?? null,
      subject: `${list.length === 1 ? `Invoice ${list[0].invoice}` : `${list.length} invoices`} past due`,
      body: [
        `Dear ${customer},`,
        "",
        opening,
        "",
        ...lines,
        "",
        `In all: ${owed}, as of ${asOf}.`,
        "",
        "If you have already paid, thank you, and please tell us the date so we can match it. If anything here is wrong, reply and we will look at it.",
        "",
        "Kind regards,",
        from,
      ].join("\n"),
      invoices: list,
    };
  });
}

/** The keys of rows whose amount, due day or payment day is in an open disagreement. */
export function disputedKeys(
  schema: Schema,
  conflicts: Array<{ rowKey: string; field: string; settled?: unknown }>,
): Set<string> {
  const watched = new Set(["amount_due", "due_date", "paid_on"].filter((f) => schema.fields.some((x) => x.name === f)));
  return new Set(conflicts.filter((c) => watched.has(c.field) && !c.settled).map((c) => c.rowKey.toLowerCase()));
}
