import { query } from "@/lib/db";
import { listDocuments, todayStr } from "@/lib/documents";
import { listBookings } from "@/lib/bookings";
import { receivedByMonth } from "@/lib/earnings";
import { buildReminders } from "@/lib/reminders";

export async function paidThisMonth(): Promise<number> {
  const today = todayStr();
  const start = `${today.slice(0, 7)}-01`;
  const [y, m] = today.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const r = await query<{ s: string }>(
    `select coalesce(sum(p.amount),0)::text s from payments p
     join documents d on d.id = p.document_id
     where d.status <> 'void' and p.deleted_at is null and p.paid_date >= $1 and p.paid_date < $2`,
    [start, next],
  );
  return Number(r[0]?.s ?? 0);
}

export async function outstandingTotal(): Promise<number> {
  const rows = await listDocuments({ type: "invoice" });
  return rows
    .filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0)
    .reduce((s, r) => s + r.balance, 0);
}

export type UpcomingEvent = {
  id: number; document_id: number; doc_type: string; number: string; label: string;
  event_date: string; start_time: string | null; end_time: string | null; venue: string; client: string | null;
};

export async function upcomingEvents(limit = 6): Promise<UpcomingEvent[]> {
  return query<UpcomingEvent>(
    `select e.id, e.document_id, d.doc_type, d.number, e.label, e.event_date, e.start_time, e.end_time, e.venue,
            case when c.name2 is not null and c.name2 <> '' then c.name || ' & ' || c.name2 else c.name end as client
     from document_events e
     join documents d on d.id = e.document_id and d.status <> 'void'
     left join clients c on c.id = d.client_id
     where e.event_date >= $1
     order by e.event_date, e.start_time nulls last, e.id
     limit $2`,
    [todayStr(), limit],
  );
}

export type HomeSummary = {
  received: number;
  overdueCount: number; overdueAmount: number;
  bookingsActive: number; bookingsNext: { title: string; date: string } | null; bookingsLate: number;
  /** shot/editing jobs due within 7 days or already late */
  awaitingDelivery: number;
  /** enquiries whose follow-up date has arrived */
  followUpsDue: number;
  invoicesOpen: number; invoicesBalance: number;
  quotesWaiting: number;
  /** Payments / quotes that deserve a WhatsApp nudge (see /reminders). */
  nudges: number;
  clients: number;
  services: number;
};

const ACTIVE = ["enquiry", "confirmed", "shot", "editing"];

/** Everything the Home launcher shows: one short status line per module, a badge only when action is needed. */
export async function homeSummary(): Promise<HomeSummary> {
  const ym = todayStr().slice(0, 7);
  const today = todayStr();
  const [month, invoices, quotes, bookings, counts] = await Promise.all([
    receivedByMonth(ym, ym),
    listDocuments({ type: "invoice" }),
    listDocuments({ type: "quote" }),
    listBookings(),
    query<{ clients: string; services: string }>(
      `select (select count(*) from clients where kind = 'own')::text clients, (select count(*) from catalog_items where active)::text services`,
    ),
  ]);
  const open = invoices.filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0);
  const overdue = open.filter((r) => r.status === "Overdue");
  const live = bookings.filter((b) => ACTIVE.includes(b.status));
  const next = live
    .filter((b) => b.nextEventDate && b.nextEventDate >= today)
    .sort((a, b) => a.nextEventDate!.localeCompare(b.nextEventDate!))[0];
  return {
    received: month[0].total,
    overdueCount: overdue.length,
    overdueAmount: overdue.reduce((s, r) => s + r.balance, 0),
    bookingsActive: live.length,
    bookingsNext: next ? { title: next.title, date: next.nextEventDate! } : null,
    awaitingDelivery: bookings.filter((b) => b.awaitingDelivery).length,
    followUpsDue: bookings.filter((b) => b.followUpDue).length,
    bookingsLate: live.filter((b) => b.dueDate && b.dueDate < today).length,
    invoicesOpen: open.length,
    invoicesBalance: open.reduce((s, r) => s + r.balance, 0),
    quotesWaiting: quotes.filter((q) => q.status === "Sent").length,
    nudges: buildReminders(invoices, quotes).length,
    clients: Number(counts[0]?.clients ?? 0),
    services: Number(counts[0]?.services ?? 0),
  };
}
