import { query } from "./db";
import { GIG_HAS_LIVE_INVOICE } from "./gigs";

export type ActivityItem = { kind: "in" | "out"; title: string; sub: string; amount: number; date: string; href: string; initials: string };

const initialsOf = (name: string) => name.split(/[\s&]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "•";
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Latest money in (invoice payments and paid freelance jobs, the same rules as Earnings) and money out (expenses), newest first. */
export async function recentActivity(limit = 5): Promise<ActivityItem[]> {
  const [pays, gigs, spend] = await Promise.all([
    query<{ id: number; amount: string; d: string; number: string; doc_id: number; who: string | null }>(
      `select p.id, p.amount::text amount, p.paid_date::text d, d.number, d.id doc_id, c.name who
       from payments p join documents d on d.id = p.document_id left join clients c on c.id = d.client_id
       where p.deleted_at is null and d.status <> 'void' and d.doc_type = 'invoice' order by p.paid_date desc, p.id desc limit $1`, [limit]),
    query<{ id: number; name: string; amount: string; d: string; who: string }>(
      `select g.id, g.name, g.payment_amount::text amount, coalesce(g.paid_date, g.shoot_date)::text d, g.owner_name who
       from freelance_gigs g where g.paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(g.paid_date, g.shoot_date) is not null
       order by coalesce(g.paid_date, g.shoot_date) desc, g.id desc limit $1`, [limit]),
    query<{ id: number; amount: string; d: string; vendor: string; category: string }>(
      "select id, amount::text amount, spent_date::text d, vendor, category from expenses order by spent_date desc, id desc limit $1", [limit]),
  ]);
  const items: ActivityItem[] = [
    ...pays.map((p): ActivityItem => ({ kind: "in", title: p.who ?? p.number, sub: `Payment · ${p.number} · ${dayLabel(p.d)}`, amount: Number(p.amount), date: p.d, href: `/invoices/${p.doc_id}`, initials: initialsOf(p.who ?? p.number) })),
    ...gigs.map((g): ActivityItem => ({ kind: "in", title: g.who || g.name, sub: `Freelance · ${g.name} · ${dayLabel(g.d)}`, amount: Number(g.amount), date: g.d, href: `/gigs/${g.id}/edit`, initials: initialsOf(g.who || g.name) })),
    ...spend.map((e): ActivityItem => ({ kind: "out", title: e.vendor || e.category, sub: `Expense · ${e.category} · ${dayLabel(e.d)}`, amount: Number(e.amount), date: e.d, href: `/earnings/expenses?m=${e.d.slice(0, 7)}`, initials: "" })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}
