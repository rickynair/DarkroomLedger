import { listBookings, type BookingListRow } from "./bookings";
import { listGigs, type GigWithInvoice } from "./gigs";
import { todayKL } from "./dates";
import { query } from "./db";

export type JobKind = "own" | "freelance";
/** One status label per job. "Cancelled" only appears for own bookings the owner cancelled. */
export type JobStatus = "Upcoming" | "To invoice" | "Awaiting payment" | "Paid" | "Cancelled";

export type JobRow = {
  key: string; kind: JobKind; id: number; title: string; who: string; date: string | null; time: string;
  amount: number; status: JobStatus; href: string; where: string;
  /** Freelance job whose photos are not handed over yet. */
  handover?: boolean;
  /** Own jobs: package category, and the few things that need attention (late delivery, delivery due soon, enquiry follow-up). */
  category?: string;
  /** Own jobs: booking stage (enquiry, confirmed...) and category id, for the extra filters. */
  stage?: string; categoryId?: number | null;
  /** Extra text the search box also matches (the client's company). */
  search?: string;
  alerts?: { id: "delivery" | "followup"; label: string; tone: "overdue" | "sent" }[];
};

const done = (s: string) => ["delivered", "closed"].includes(s);

/** Own booking: Paid when everything invoiced is received; Upcoming while the shoot is ahead; To invoice when nothing is billed yet; else Awaiting payment. */
export function bookingJobStatus(b: Pick<BookingListRow, "status" | "invoiced" | "paid" | "balance" | "nextEventDate">, today: string): JobStatus {
  if (b.status === "cancelled") return "Cancelled";
  if (b.invoiced > 0 && b.balance <= 0) return "Paid";
  if (b.status === "enquiry" && b.invoiced <= 0) return "Upcoming"; // not a confirmed job yet, so nothing to invoice
  const ahead = !b.nextEventDate || b.nextEventDate >= today;
  if (ahead && !done(b.status)) return "Upcoming";
  if (b.invoiced <= 0) return "To invoice";
  return "Awaiting payment";
}

/** Freelance job: a sent invoice decides money status; otherwise the job's own paid flag and shoot date. */
export function gigJobStatus(g: Pick<GigWithInvoice, "paid" | "shoot_date" | "invoice">, today: string): JobStatus {
  const ahead = !g.shoot_date || g.shoot_date >= today;
  if (g.invoice?.counted) return g.invoice.balance <= 0 && g.invoice.total > 0 ? "Paid" : ahead ? "Upcoming" : "Awaiting payment";
  if (g.paid) return "Paid";
  return ahead ? "Upcoming" : "To invoice";
}

export async function listJobs(): Promise<JobRow[]> {
  const today = todayKL();
  const [bookings, gigs, venues, companies] = await Promise.all([
    listBookings(),
    listGigs({ sort: "desc" }),
    query<{ booking_id: number; venue: string }>(
      "select distinct on (booking_id) booking_id, venue from booking_events where venue <> '' order by booking_id, event_date nulls last, id"),
    query<{ id: number; company: string }>("select b.id, c.company from bookings b join clients c on c.id = b.client_id where coalesce(c.company, '') <> ''"),
  ]);
  const companyOf = new Map(companies.map((c) => [c.id, c.company]));
  const venueOf = new Map(venues.map((v) => [v.booking_id, v.venue]));
  const own = bookings.map((b): JobRow => ({
    key: `b${b.id}`, kind: "own", id: b.id, title: b.title, who: b.clientName, date: b.nextEventDate, time: "",
    amount: b.invoiced > 0 ? b.invoiced : (b.expectedAmount ?? 0), stage: b.status, categoryId: b.categoryId, status: bookingJobStatus(b, today), href: `/bookings/${b.id}`, where: venueOf.get(b.id) ?? "",
    category: b.categoryName ?? "", search: companyOf.get(b.id) ?? "",
    alerts: [
      ...(b.deliveryOverdue ? [{ id: "delivery" as const, label: "Delivery overdue", tone: "overdue" as const }]
        : b.awaitingDelivery ? [{ id: "delivery" as const, label: `Due ${b.dueDate}`, tone: "sent" as const }] : []),
      ...(b.followUpDue ? [{ id: "followup" as const, label: "Follow up", tone: "overdue" as const }] : []),
    ],
  }));
  const free = gigs.map((g): JobRow => ({
    key: `g${g.id}`, kind: "freelance", id: g.id, title: g.name, who: g.owner_name, date: g.shoot_date,
    time: g.start_time ?? g.shoot_time, amount: g.invoice?.counted ? g.invoice.total : g.payment_amount,
    status: gigJobStatus(g, today), href: `/gigs/${g.id}/edit`, where: g.location, handover: g.photos_handover === "Incomplete",
  }));
  return sortJobs([...own, ...free], today);
}

/** Date order: soonest upcoming first, then past jobs newest first, undated last. */
export function sortJobs(rows: JobRow[], today: string): JobRow[] {
  const bucket = (r: JobRow) => (!r.date ? 2 : r.date >= today ? 0 : 1);
  return [...rows].sort((a, b) => bucket(a) - bucket(b)
    || (bucket(a) === 0 ? (a.date ?? "").localeCompare(b.date ?? "") : (b.date ?? "").localeCompare(a.date ?? ""))
    || a.key.localeCompare(b.key));
}

/** Jobs (either kind) already on a date, for the clash warning. `skip` leaves out the job being edited. */
export async function jobsOnDate(date: string, skip?: { kind: JobKind; id: number }): Promise<{ kind: JobKind; id: number; title: string; time: string }[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const [own, free] = await Promise.all([
    query<{ id: number; title: string; start_time: string | null }>(
      `select distinct on (b.id) b.id, b.title, e.start_time from booking_events e join bookings b on b.id = e.booking_id
       where e.event_date = $1 and b.status not in ('cancelled','closed') order by b.id, e.start_time nulls last`, [date]),
    query<{ id: number; name: string; start_time: string | null; shoot_time: string }>(
      "select id, name, start_time, shoot_time from freelance_gigs where shoot_date = $1", [date]),
  ]);
  return [
    ...own.filter((r) => !(skip?.kind === "own" && skip.id === r.id)).map((r) => ({ kind: "own" as const, id: r.id, title: r.title, time: (r.start_time ?? "").slice(0, 5) })),
    ...free.filter((r) => !(skip?.kind === "freelance" && skip.id === r.id)).map((r) => ({ kind: "freelance" as const, id: r.id, title: r.name, time: (r.start_time ?? "").slice(0, 5) || r.shoot_time })),
  ];
}
