import { cache } from "react";
import { query } from "./db";
import { todayKL } from "./dates";
import { listDocuments } from "./documents";
import { GIG_HAS_LIVE_INVOICE } from "./gigs";

/** "Earnings" = money received: invoice payments (by paid date) + freelance jobs marked paid
 *  (by paid date, falling back to the shoot date). Void invoices are ignored.
 *  No double counting: a freelance job that has a sent invoice counts ONLY through that invoice's payments
 *  (shown as freelance income); its own paid flag is skipped. */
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
export const receivedByMonth = cache(async (fromYm: string, toYm: string): Promise<Month[]> => {
  const from = `${fromYm}-01`;
  const to = `${addMonths(toYm, 1)}-01`;
  const [inv, gig] = await Promise.all([
    query<{ ym: string; s: string }>(
      `select to_char(p.paid_date,'YYYY-MM') ym, sum(p.amount)::text s
       from payments p join documents d on d.id = p.document_id left join clients cl on cl.id = d.client_id
       where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2
         and d.gig_id is null and coalesce(cl.kind,'own') <> 'freelance' group by 1`,
      [from, to],
    ),
    query<{ ym: string; s: string }>(
      `select ym, sum(s)::text s from (
         select to_char(coalesce(paid_date, shoot_date),'YYYY-MM') ym, payment_amount s
         from freelance_gigs g
         where paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2
         union all
         select to_char(p.paid_date,'YYYY-MM'), p.amount
         from payments p join documents d on d.id = p.document_id left join clients cl on cl.id = d.client_id
         where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2
           and (d.gig_id is not null or cl.kind = 'freelance')
       ) x group by 1`,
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
});

/** Received in a year by source: each invoice category, plus Freelance. Biggest first. */
export async function receivedBySource(year: number): Promise<{ name: string; total: number; jobs: number }[]> {
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;
  const [inv, gig] = await Promise.all([
    query<{ name: string; s: string; n: number }>(
      `select coalesce(c.name,'No category') name, sum(p.amount)::text s, count(distinct d.id)::int n
       from payments p join documents d on d.id = p.document_id left join categories c on c.id = d.category_id left join clients cl on cl.id = d.client_id
       where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2
         and d.gig_id is null and coalesce(cl.kind,'own') <> 'freelance' group by 1`,
      [from, to],
    ),
    query<{ s: string; n: number }>(
      `select (coalesce((select sum(payment_amount) from freelance_gigs g
         where paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2), 0)
       + coalesce((select sum(p.amount) from payments p join documents d on d.id = p.document_id left join clients cl on cl.id = d.client_id
         where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2
           and (d.gig_id is not null or cl.kind = 'freelance')), 0))::text s,
       ((select count(*) from freelance_gigs g
         where paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2)
       + (select count(distinct d.id) from payments p join documents d on d.id = p.document_id left join clients cl on cl.id = d.client_id
         where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2
           and (d.gig_id is not null or cl.kind = 'freelance')))::int n`,
      [from, to],
    ),
  ]);
  const rows = inv.map((r) => ({ name: r.name, total: round(Number(r.s)), jobs: r.n }));
  const f = round(Number(gig[0]?.s ?? 0));
  if (f > 0) rows.push({ name: "Freelance", total: f, jobs: gig[0]?.n ?? 0 });
  return rows.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
}

/** Money still to come in: balances on sent invoices + unpaid freelance jobs already shot (date passed or ticked Done).
 *  Jobs with a sent invoice are in the invoice balances; jobs not shot yet are "Upcoming", as on the Freelance page. */
export const stillToCollect = cache(async (): Promise<{ invoices: number; freelance: number; overdue: number; total: number }> => {
  const [docs, g] = await Promise.all([
    listDocuments({ type: "invoice" }),
    query<{ s: string }>(`select coalesce(sum(payment_amount),0)::text s from freelance_gigs g
      where not paid and (done or shoot_date < $1) and not ${GIG_HAS_LIVE_INVOICE}`, [todayKL()]),
  ]);
  const open = docs.filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0);
  const invoices = round(open.reduce((s, r) => s + r.balance, 0));
  const overdue = round(open.filter((r) => r.status === "Overdue").reduce((s, r) => s + r.balance, 0));
  const freelance = round(Number(g[0]?.s ?? 0));
  return { invoices, freelance, overdue, total: round(invoices + freelance) };
});

/** % change as a short label, or null when there is nothing to compare with. */
export function pctChange(now: number, before: number): { pct: number; label: string } | null {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return { pct, label: `${pct > 0 ? "+" : ""}${pct}%` };
}

export const currentYm = () => todayKL().slice(0, 7);

/** Year-to-date received (same rules as the Earnings page) against the optional yearly target. */
export const yearProgress = cache(async (): Promise<{ year: number; received: number; target: number | null; pct: number | null }> => {
  const ym = currentYm();
  const year = Number(ym.slice(0, 4));
  const [months, t] = await Promise.all([
    receivedByMonth(`${year}-01`, ym),
    query<{ t: string | null }>("select yearly_target::text t from business_profile where id = 1"),
  ]);
  const received = round(months.reduce((s, m) => s + m.total, 0));
  const target = t[0]?.t ? Number(t[0].t) : null;
  return { year, received, target: target && target > 0 ? target : null, pct: target && target > 0 ? Math.round((received / target) * 100) : null };
});

export type AgeBucket = { key: "notdue" | "d7" | "d30" | "d31"; label: string; amount: number; count: number };

/** Open invoice balances grouped by how long they are past due. Freelance jobs without an invoice have no due date, so they are left out. */
export async function receivablesAgeing(): Promise<AgeBucket[]> {
  const today = todayKL();
  const docs = await listDocuments({ type: "invoice" });
  const b: AgeBucket[] = [
    { key: "notdue", label: "Not due yet", amount: 0, count: 0 }, { key: "d7", label: "1–7 days late", amount: 0, count: 0 },
    { key: "d30", label: "8–30 days late", amount: 0, count: 0 }, { key: "d31", label: "31+ days late", amount: 0, count: 0 },
  ];
  for (const r of docs) {
    if (r.storedStatus === "draft" || r.storedStatus === "void" || r.balance <= 0) continue;
    const due = r.nextDue ?? r.dueDate;
    const late = due ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000) : 0;
    const k = late <= 0 ? 0 : late <= 7 ? 1 : late <= 30 ? 2 : 3;
    b[k].amount = round(b[k].amount + r.balance); b[k].count++;
  }
  return b;
}

/* ------------------------------- profit view ------------------------------ */

/** A booking cost counts when it is paid: on its paid date, else (older rows) its due date, else the day it was entered. */
const COST_DATE = "coalesce(paid_date, due_date, (created_at at time zone 'Asia/Kuala_Lumpur')::date)";

export type ProfitMonth = Month & { costs: number; expenses: number; profit: number };

/** Profit per month = received (jobs + freelance) - booking costs paid - other expenses, for [fromYm, toYm] inclusive. */
export async function profitByMonth(fromYm: string, toYm: string): Promise<ProfitMonth[]> {
  const from = `${fromYm}-01`;
  const to = `${addMonths(toYm, 1)}-01`;
  const [months, costs, exps] = await Promise.all([
    receivedByMonth(fromYm, toYm),
    query<{ ym: string; s: string }>(
      `select to_char(${COST_DATE},'YYYY-MM') ym, sum(amount)::text s from booking_costs
       where paid and ${COST_DATE} >= $1 and ${COST_DATE} < $2 group by 1`,
      [from, to],
    ),
    query<{ ym: string; s: string }>(
      `select to_char(spent_date,'YYYY-MM') ym, sum(amount)::text s from expenses
       where spent_date >= $1 and spent_date < $2 group by 1`,
      [from, to],
    ),
  ]);
  return months.map((m) => {
    const c = round(Number(costs.find((r) => r.ym === m.ym)?.s ?? 0));
    const e = round(Number(exps.find((r) => r.ym === m.ym)?.s ?? 0));
    return { ...m, costs: c, expenses: e, profit: round(m.total - c - e) };
  });
}

/** Booking costs not yet paid (all time), shown as "still to pay". */
export async function stillToPay(): Promise<{ total: number; count: number }> {
  const r = await query<{ s: string; n: string }>("select coalesce(sum(amount),0)::text s, count(*)::text n from booking_costs where not paid");
  return { total: round(Number(r[0]?.s ?? 0)), count: Number(r[0]?.n ?? 0) };
}

/** Margin as a whole-number percent of received, or null when nothing was received. */
export const marginPct = (profit: number, received: number) => (received > 0 ? Math.round((profit / received) * 100) : null);


/* ------------------------------- more views -------------------------------- */

export type ClientIncome = { name: string; total: number; jobs: number };

/** Received in a year per client (same rules as the month totals: invoice payments, plus paid freelance jobs that have no live invoice). Top rows only. */
export async function receivedByClient(year: number, limit = 10): Promise<ClientIncome[]> {
  const from = `${year}-01-01`, to = `${year + 1}-01-01`;
  const rows = await query<{ name: string; s: string; n: number }>(
    `select name, sum(s)::text s, sum(n)::int n from (
       select coalesce(cl.name,'No client') name, sum(p.amount) s, count(distinct d.id) n
       from payments p join documents d on d.id = p.document_id left join clients cl on cl.id = d.client_id
       where d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' and p.paid_date >= $1 and p.paid_date < $2 group by 1
       union all
       select coalesce(cl.name, nullif(g.owner_name,''), 'No client'), g.payment_amount, 1
       from freelance_gigs g left join clients cl on cl.id = g.client_id
       where paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(paid_date, shoot_date) >= $1 and coalesce(paid_date, shoot_date) < $2
     ) x group by name order by sum(s) desc, name limit $3`,
    [from, to, limit],
  );
  return rows.map((r) => ({ name: r.name, total: round(Number(r.s)), jobs: r.n })).filter((r) => r.total > 0);
}

/** Expenses in a year by category, biggest first. */
export async function expensesByCategory(year: number): Promise<{ name: string; total: number }[]> {
  const rows = await query<{ name: string; s: string }>(
    "select category name, sum(amount)::text s from expenses where spent_date >= $1 and spent_date < $2 group by 1 order by sum(amount) desc",
    [`${year}-01-01`, `${year + 1}-01-01`],
  );
  return rows.map((r) => ({ name: r.name, total: round(Number(r.s)) })).filter((r) => r.total > 0);
}

/** Shoots per month of a year: dates of my jobs (not cancelled or still an enquiry) and freelance jobs. */
export async function shootsByMonth(year: number): Promise<{ ym: string; mine: number; freelance: number }[]> {
  const from = `${year}-01-01`, to = `${year + 1}-01-01`;
  const [own, free] = await Promise.all([
    query<{ ym: string; n: number }>(
      `select to_char(e.event_date,'YYYY-MM') ym, count(distinct (e.booking_id, e.event_date))::int n from booking_events e join bookings b on b.id = e.booking_id
       where e.event_date >= $1 and e.event_date < $2 and b.status not in ('cancelled','enquiry') group by 1`, [from, to]),
    query<{ ym: string; n: number }>(
      "select to_char(shoot_date,'YYYY-MM') ym, count(*)::int n from freelance_gigs where shoot_date >= $1 and shoot_date < $2 group by 1", [from, to]),
  ]);
  return Array.from({ length: 12 }, (_, i) => {
    const ym = ymOf(year, i + 1);
    return { ym, mine: own.find((r) => r.ym === ym)?.n ?? 0, freelance: free.find((r) => r.ym === ym)?.n ?? 0 };
  });
}
