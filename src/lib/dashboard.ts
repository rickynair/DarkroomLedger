import { query } from "./db";
import { todayKL } from "./dates";
import { listBookings, type BookingStatus } from "./bookings";
import { addMonths, receivedByMonth, stillToCollect, pctChange, yearProgress, receivablesAgeing, type AgeBucket } from "./earnings";
import { listGigs } from "./gigs";

export type WeekItem = {
  kind: "own" | "freelance"; date: string; title: string; who: string; href: string; time: string;
};

export type Dashboard = {
  week: WeekItem[];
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
  const [months, collect, bookings, gigs, events, year, ageing] = await Promise.all([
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
