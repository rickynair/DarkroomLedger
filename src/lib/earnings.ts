import { query } from "./db";
import { todayKL } from "./dates";
import { listDocuments } from "./documents";

/** "Earnings" = money received: invoice payments (by paid date) + freelance jobs marked paid
 *  (by paid date, falling back to the shoot date). Void invoices are ignored. */
export type Month = { ym: string; mine: number; freelance: number; total: number };

export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const ymOf = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return ymOf(Math.floor(i / 12), (i % 12) + 1);
};
export const monthLabel = (ym: string, long = false) => {
  const [y, m] = ym.split("-").map(Number);
  return `${(long ? MONTHS_LONG : MONTHS_SHORT)[m - 1]} ${y}`;
};
export const isYm = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const round = (n: number) => Math.round(n * 100) / 100;

/** Received per month for [fromYm, toYm] inclusive (zero-filled). */
export async function receivedByMonth(fromYm: string, toYm: string): Promise<Month[]> {
  const from = `${fromYm}-01`;
  const to = `${addMonths(toYm, 1)}-01`;
  const [inv, gig] = await Promise.all([
    query<{ ym: string; s: string }>(
      `select to_char(p.paid_date,'YYYY-MM') ym, sum(p.amount)::text s
       from payments p join documents d on d.id = p.document_id
       where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2 group by 1`,
      [from, to],
    ),
    query<{ ym: string; s: string }>(
      `select to_char(coalesce(paid_date, shoot_date),'YYYY-MM') ym, sum(payment_amount)::text s
       from freelance_gigs
       where paid and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2 group by 1`,
      [from, to],
    ),
  ]);
  const out: Month[] = [];
  for (let ym = fromYm; ym <= toYm; ym = addMonths(ym, 1)) {
    const mine = round(Number(inv.find((r) => r.ym === ym)?.s ?? 0));
    const freelance = round(Number(gig.find((r) => r.ym === ym)?.s ?? 0));
    out.push({ ym, mine, freelance, total: round(mine + freelance) });
  }
  return out;
}

/** Received in a year by source: each invoice category, plus Freelance. Biggest first. */
export async function receivedBySource(year: number): Promise<{ name: string; total: number }[]> {
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;
  const [inv, gig] = await Promise.all([
    query<{ name: string; s: string }>(
      `select coalesce(c.name,'No category') name, sum(p.amount)::text s
       from payments p join documents d on d.id = p.document_id left join categories c on c.id = d.category_id
       where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2 group by 1`,
      [from, to],
    ),
    query<{ s: string }>(
      `select coalesce(sum(payment_amount),0)::text s from freelance_gigs
       where paid and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2`,
      [from, to],
    ),
  ]);
  const rows = inv.map((r) => ({ name: r.name, total: round(Number(r.s)) }));
  const f = round(Number(gig[0]?.s ?? 0));
  if (f > 0) rows.push({ name: "Freelance", total: f });
  return rows.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
}

/** Money still to come in: balances on sent invoices + freelance jobs not yet paid. */
export async function stillToCollect(): Promise<{ invoices: number; freelance: number; overdue: number; total: number }> {
  const [docs, g] = await Promise.all([
    listDocuments({ type: "invoice" }),
    query<{ s: string }>("select coalesce(sum(payment_amount),0)::text s from freelance_gigs where not paid"),
  ]);
  const open = docs.filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0);
  const invoices = round(open.reduce((s, r) => s + r.balance, 0));
  const overdue = round(open.filter((r) => r.status === "Overdue").reduce((s, r) => s + r.balance, 0));
  const freelance = round(Number(g[0]?.s ?? 0));
  return { invoices, freelance, overdue, total: round(invoices + freelance) };
}

/** % change as a short label, or null when there is nothing to compare with. */
export function pctChange(now: number, before: number): { pct: number; label: string } | null {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return { pct, label: `${pct > 0 ? "+" : ""}${pct}%` };
}

export const currentYm = () => todayKL().slice(0, 7);
