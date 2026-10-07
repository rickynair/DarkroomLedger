import { query } from "./db";
import { todayKL } from "./dates";
import { listDocuments } from "./documents";
import { computeTotals, round2 } from "./money";
import { clientDisplayName } from "./clients";
import { profitByMonth, MONTHS_SHORT } from "./earnings";

/** Accountant CSVs. Years are Malaysia calendar years (dates are stored as plain dates, so no timezone shifts). */

export function parseYear(v: string | null | undefined): number {
  const now = Number(todayKL().slice(0, 4));
  const y = Number(v);
  return Number.isInteger(y) && y >= 2000 && y <= now + 1 ? y : now;
}

type Cell = string | number | null | undefined;

/** UTF-8 with BOM and CRLF so Excel opens RM, Chinese and Tamil names correctly. Money is plain 1234.50. */
export function toCsv(header: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v == null) return "";
    if (typeof v === "number") return v.toFixed(2);
    // Stop a spreadsheet treating text like "=1+1" as a formula.
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function csvResponse(name: string, year: number, body: string) {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="darkroom-ledger-${name}-${year}.csv"`,
      "cache-control": "no-store",
    },
  });
}

/**
 * Payments that were removed or voided are not income. Another change adds payments.deleted_at (and maybe voided_at),
 * so look at the live schema and only filter on columns that exist.
 */
export async function livePaymentsSql(alias = "p"): Promise<string> {
  const cols = await query<{ column_name: string }>(
    "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'payments' and column_name in ('deleted_at','voided_at')",
  );
  return cols.map((c) => ` and ${alias}.${c.column_name} is null`).join("");
}

const yearRange = (y: number) => [`${y}-01-01`, `${y + 1}-01-01`];

export async function invoicesCsv(year: number): Promise<string> {
  const [from, to] = yearRange(year);
  // Issued invoices only: drafts are not invoices yet. Void ones are listed (so numbering has no gaps) with zero amounts.
  const docs = (await listDocuments({ type: "invoice" })).filter((d) => d.storedStatus !== "draft" && d.issueDate >= from && d.issueDate < to);
  const ids = docs.map((d) => d.id);
  const [meta, items] = ids.length
    ? await Promise.all([
        query<{ id: number; discount_type: "percent" | "amount"; discount_value: string; tax_enabled: boolean; tax_rate: string }>(
          "select id, discount_type, discount_value, tax_enabled, tax_rate from documents where id = any($1::int[])", [ids]),
        query<{ document_id: number; qty: string; rate: string }>("select document_id, qty, rate from document_items where document_id = any($1::int[])", [ids]),
      ])
    : [[], []];
  const rows = docs
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.number.localeCompare(b.number))
    .map((d) => {
      const m = meta.find((x) => x.id === d.id)!;
      const t = computeTotals({
        items: items.filter((i) => i.document_id === d.id), discountType: m.discount_type, discountValue: m.discount_value,
        taxEnabled: m.tax_enabled, taxRate: m.tax_rate,
      });
      const void_ = d.storedStatus === "void";
      const z = (n: number) => (void_ ? 0 : round2(n));
      return [d.number, d.clientName, d.issueDate, d.dueDate ?? d.nextDue ?? "", d.status,
        z(t.subtotal), z(t.discount), z(t.tax), z(t.total), z(d.paid), z(d.balance), d.categoryName ?? ""];
    });
  return toCsv(["Invoice no", "Client", "Issue date", "Due date", "Status", "Subtotal", "Discount", "Tax", "Total", "Paid", "Balance", "Category"], rows);
}

export async function paymentsCsv(year: number): Promise<string> {
  const [from, to] = yearRange(year);
  const live = await livePaymentsSql("p");
  const rows = await query<{ paid_date: string; number: string; name: string; name2: string | null; method: string; note: string; amount: string }>(
    `select p.paid_date, d.number, c.name, c.name2, p.method, p.note, p.amount
     from payments p join documents d on d.id = p.document_id left join clients c on c.id = d.client_id
     where d.doc_type = 'invoice' and d.status <> 'void' and p.paid_date >= $1 and p.paid_date < $2${live}
     order by p.paid_date, p.id`,
    [from, to],
  );
  return toCsv(
    ["Date", "Invoice no", "Client", "Method", "Reference / note", "Amount"],
    rows.map((r) => [r.paid_date, r.number, r.name ? clientDisplayName({ name: r.name, name2: r.name2 }) : "", r.method, r.note, round2(Number(r.amount))]),
  );
}

/** Other expenses plus booking costs that have been paid (freelancers, editors, vendors), by the date they were paid. */
export async function expensesCsv(year: number): Promise<string> {
  const [from, to] = yearRange(year);
  const rows = await query<{ d: string; kind: string; category: string; payee: string; note: string; booking: string; receipt: string; amount: string }>(
    `select * from (
       select e.spent_date d, 'Expense' kind, e.category, e.vendor payee, e.note, coalesce(b.title, g.name, '') booking, e.receipt_note receipt, e.amount, e.id, 0 ord
       from expenses e left join bookings b on b.id = e.booking_id left join freelance_gigs g on g.id = e.gig_id
       where e.spent_date >= $1 and e.spent_date < $2
       union all
       select coalesce(k.paid_date, k.due_date, (k.created_at at time zone 'Asia/Kuala_Lumpur')::date) d, 'Booking cost' kind,
         initcap(k.kind), coalesce(nullif(k.payee,''), v.name, ''), concat_ws(' - ', nullif(k.role,''), nullif(k.description,'')), b.title, '', k.amount, k.id, 1
       from booking_costs k join bookings b on b.id = k.booking_id left join vendors v on v.id = k.vendor_id
       where k.paid and coalesce(k.paid_date, k.due_date, (k.created_at at time zone 'Asia/Kuala_Lumpur')::date) >= $1
         and coalesce(k.paid_date, k.due_date, (k.created_at at time zone 'Asia/Kuala_Lumpur')::date) < $2
     ) x order by d, ord, id`,
    [from, to],
  );
  return toCsv(
    ["Date", "Type", "Category", "Paid to", "Note", "Job", "Receipt note", "Amount"],
    rows.map((r) => [r.d, r.kind, r.category, r.payee, r.note, r.booking, r.receipt, round2(Number(r.amount))]),
  );
}

export async function summaryCsv(year: number): Promise<string> {
  const months = await profitByMonth(`${year}-01`, `${year}-12`);
  const invoiced = (await listDocuments({ type: "invoice" })).filter((d) => d.storedStatus !== "draft" && d.storedStatus !== "void" && d.issueDate.startsWith(`${year}-`));
  const rows = months.map((m, i) => [
    `${MONTHS_SHORT[i]} ${year}`,
    round2(invoiced.filter((d) => d.issueDate.slice(5, 7) === m.ym.slice(5)).reduce((s, d) => s + d.total, 0)),
    m.mine, m.freelance, m.total, m.costs, m.expenses, m.profit,
  ] as Cell[]);
  const sum = (k: number) => round2(rows.reduce((s, r) => s + (r[k] as number), 0));
  rows.push(["Total", sum(1), sum(2), sum(3), sum(4), sum(5), sum(6), sum(7)]);
  return toCsv(
    ["Month", "Invoiced", "Received (invoices)", "Received (freelance)", "Total received", "Booking costs paid", "Other expenses", "Profit"],
    rows,
  );
}
