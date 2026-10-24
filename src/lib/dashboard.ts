import { query } from "./db";
import { todayKL } from "./dates";
import { listBookings, type BookingStatus } from "./bookings";
import { addMonths, receivedByMonth, stillToCollect, pctChange, yearProgress, receivablesAgeing, type AgeBucket } from "./earnings";
import { GIG_HAS_LIVE_INVOICE, listGigs } from "./gigs";

export type WeekItem = {
  kind: "own" | "freelance"; date: string; title: string; who: string; href: string; time: string;
};

export type ActivityItem = { kind: "in" | "out"; title: string; sub: string; amount: number; date: string; href: string; initials: string };

export type Dashboard = {
  week: WeekItem[];
  activity: ActivityItem[];
  yearChange: ReturnType<typeof pctChange>;
  today: WeekItem[];
  year: Awaited<ReturnType<typeof yearProgress>>;
  ageing: AgeBucket[];
  money: { thisMonth: number; lastMonth: number; change: ReturnType<typeof pctChange>; toCollect: number; overdue: number };
  pipeline: { status: BookingStatus; label: string; count: number }[];
  freelance: { upcoming: number; unpaidCount: number; unpaidTotal: number; toHandOver: number; toInvoice: number };
};

const PIPE: { status: BookingStatus; label: string }[] = [
  { status: "enquiry", label: "Enquiry" }, { status: "confirmed", label: "Confirmed" },
  { status: "shot", label: "Shot" }, { status: "editing", label: "Editing" },
];

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/** Read-only roll-up for the Home dashboard. Uses the same helpers as Earnings/Bookings so the numbers agree. */
export async function dashboardData(): Promise<Dashboard> {
  const today = todayKL();
  const ym = today.slice(0, 7);
  const weekEnd = addDays(today, 6);
  const lastYearEnd = `${Number(ym.slice(0, 4)) - 1}-${ym.slice(5)}`;
  const [months, collect, bookings, gigs, events, year, ageing, lastYtd, activity] = await Promise.all([
    receivedByMonth(addMonths(ym, -1), ym),
    stillToCollect(),
    listBookings(),
    listGigs({ sort: "asc" }),
    query<{ booking_id: number; title: string; client: string | null; event_date: string; start_time: string | null }>(
      `select e.booking_id, b.title, c.name client, e.event_date, e.start_time
       from booking_events e join bookings b on b.id = e.booking_id left join clients c on c.id = b.client_id
       where e.event_date >= $1 and e.event_date <= $2 and b.status in ('enquiry','confirmed','shot','editing')
       order by e.event_date, e.start_time nulls last`,
      [today, weekEnd],
    ),
    yearProgress(),
    receivablesAgeing(),
    receivedByMonth(`${Number(ym.slice(0, 4)) - 1}-01`, lastYearEnd),
    recentActivity(5),
  ]);
  const week: WeekItem[] = [
    ...events.map((e): WeekItem => ({ kind: "own", date: e.event_date, title: e.title, who: e.client ?? "", href: `/bookings/${e.booking_id}`, time: (e.start_time ?? "").slice(0, 5) })),
    ...gigs.filter((g) => g.shoot_date && g.shoot_date >= today && g.shoot_date <= weekEnd).map((g): WeekItem => ({
      kind: "freelance", date: g.shoot_date!, title: g.name, who: g.owner_name, href: `/gigs/${g.id}/edit`, time: (g.start_time ?? "").slice(0, 5) || g.shoot_time,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const [last, now] = months;
  const live = bookings.filter((b) => PIPE.some((p) => p.status === b.status));
  const unpaid = gigs.filter((g) => !g.paid && !g.invoice?.counted);
  return {
    week,
    activity,
    yearChange: pctChange(year.received, lastYtd.reduce((t, m) => t + m.total, 0)),
    today: week.filter((w) => w.date === today),
    year,
    ageing,
    money: { thisMonth: now.total, lastMonth: last.total, change: pctChange(now.total, last.total), toCollect: collect.total, overdue: collect.overdue },
    pipeline: PIPE.map((p) => ({ ...p, count: live.filter((b) => b.status === p.status).length })),
    freelance: {
      upcoming: gigs.filter((g) => g.shoot_date && g.shoot_date >= today).length,
      unpaidCount: unpaid.length,
      unpaidTotal: unpaid.reduce((s, g) => s + g.payment_amount, 0),
      toHandOver: gigs.filter((g) => g.shoot_date && g.shoot_date <= today && g.photos_handover === "Incomplete").length,
      toInvoice: gigs.filter((g) => !g.invoice && !g.paid && g.shoot_date && g.shoot_date <= today).length,
    },
  };
}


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
