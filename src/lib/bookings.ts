import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, query, queryOne } from "./db";
import { clientDisplayName, type Client } from "./clients";
import { DocError, friendlyIssue, listDocuments, type DocumentListRow } from "./documents";
import { todayKL } from "./dates";
import { isStepKey, progress, type Checklist } from "./checklist";
import { round2 } from "./money";

export const BOOKING_STATUSES = ["enquiry", "confirmed", "shot", "editing", "delivered", "closed", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);
const num = (v: unknown) => Number(v ?? 0);

/* ----------------------------- validation ------------------------------ */

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optDate = z.union([z.literal(""), dateStr]).nullable().optional().transform((v) => v || null);
const optTime = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).nullable().optional().transform((v) => v || null);
const id = z.number().int().positive().nullable().optional().transform((v) => v ?? null);

export const bookingInputSchema = z.object({
  clientId: id,
  categoryId: id,
  title: z.string().trim().min(1).max(200),
  status: z.enum(BOOKING_STATUSES),
  hasAlbum: z.boolean(),
  amendmentRounds: z.string().trim().max(60).default(""),
  dueDate: optDate,
  dueTime: z.enum(["", "AM", "PM"]).default(""),
  notes: z.string().max(4000).default(""),
  events: z.array(z.object({
    label: z.string().trim().max(120).default(""),
    eventDate: optDate,
    startTime: optTime,
    endTime: optTime,
    venue: z.string().trim().max(300).default(""),
    crew: z.string().trim().max(300).default(""),
    notes: z.string().trim().max(1000).default(""),
  })).max(50),
});
export type BookingInput = z.infer<typeof bookingInputSchema>;

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function parseBookingInput(raw: unknown): BookingInput {
  const r = bookingInputSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    if (i.path[0] === "title" && i.code === "too_small") throw new DocError("Please enter a booking title.");
    if (i.path[0] === "status") throw new DocError("Please choose a valid status.");
    throw new DocError(friendlyIssue(i));
  }
  r.data.events.forEach((e, n) => {
    if (e.startTime && e.endTime && mins(e.endTime) <= mins(e.startTime))
      throw new DocError(`Event ${n + 1}: end time must be after the start time.`);
  });
  return r.data;
}

/* ------------------------------- reading -------------------------------- */

type BookingRow = {
  id: number; client_id: number | null; category_id: number | null; title: string; status: BookingStatus;
  has_album: boolean; amendment_rounds: string; due_date: string | null; due_time: "" | "AM" | "PM";
  notes: string; checklist: unknown; created_at: Date;
};
type EventRow = {
  id: number; booking_id: number; label: string; event_date: string | null; start_time: string | null;
  end_time: string | null; venue: string; crew: string; notes: string;
};
export type BookingEvent = {
  id: number; label: string; eventDate: string | null; startTime: string | null; endTime: string | null;
  venue: string; crew: string; notes: string;
};
const mapEvent = (e: EventRow): BookingEvent => ({
  id: e.id, label: e.label, eventDate: e.event_date, startTime: hhmm(e.start_time), endTime: hhmm(e.end_time),
  venue: e.venue, crew: e.crew, notes: e.notes,
});
const mapChecklist = (v: unknown): Checklist => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Checklist = {};
  for (const k of Object.keys(o)) if (o[k] === true && isStepKey(k)) out[k] = true;
  return out;
};

export type BookingFinancials = { invoiced: number; paid: number; balance: number };
/** Totals across linked invoices. Drafts are not counted as invoiced; quotes are never counted. */
export function bookingFinancials(docs: Pick<DocumentListRow, "docType" | "storedStatus" | "total" | "paid" | "balance">[]): BookingFinancials {
  let invoiced = 0, paid = 0, balance = 0;
  for (const d of docs) {
    if (d.docType !== "invoice" || d.storedStatus === "void") continue;
    paid += d.paid;
    if (d.storedStatus === "draft") continue;
    invoiced += d.total;
    balance += d.balance;
  }
  return { invoiced: round2(invoiced), paid: round2(paid), balance: round2(balance) };
}

export type Booking = {
  id: number; clientId: number | null; client: Client | null; clientName: string;
  categoryId: number | null; categoryName: string | null; title: string; status: BookingStatus;
  hasAlbum: boolean; amendmentRounds: string; dueDate: string | null; dueTime: "" | "AM" | "PM";
  notes: string; checklist: Checklist; events: BookingEvent[]; createdAt: Date;
};

export async function getBooking(bookingId: number): Promise<Booking | null> {
  if (!Number.isInteger(bookingId)) return null;
  const b = await queryOne<BookingRow>("select * from bookings where id = $1", [bookingId]);
  if (!b) return null;
  const [events, client, cat] = await Promise.all([
    query<EventRow>("select * from booking_events where booking_id = $1 order by event_date nulls last, start_time nulls last, position, id", [bookingId]),
    b.client_id ? queryOne<Client>("select id, name, name2, company, email, phone, address from clients where id = $1", [b.client_id]) : Promise.resolve(null),
    b.category_id ? queryOne<{ name: string }>("select name from categories where id = $1", [b.category_id]) : Promise.resolve(null),
  ]);
  return {
    id: b.id, clientId: b.client_id, client, clientName: client ? clientDisplayName(client) : "",
    categoryId: b.category_id, categoryName: cat?.name ?? null, title: b.title, status: b.status,
    hasAlbum: b.has_album, amendmentRounds: b.amendment_rounds, dueDate: b.due_date, dueTime: b.due_time,
    notes: b.notes, checklist: mapChecklist(b.checklist), events: events.map(mapEvent), createdAt: b.created_at,
  };
}

export type BookingListRow = {
  id: number; title: string; status: BookingStatus; clientId: number | null; clientName: string;
  categoryId: number | null; categoryName: string | null; hasAlbum: boolean;
  nextEventDate: string | null; dueDate: string | null; dueTime: "" | "AM" | "PM";
  progress: ReturnType<typeof progress>; invoiced: number; paid: number; balance: number;
};

export async function listBookings(opts: { search?: string | null; status?: string | null; categoryId?: number | null } = {}): Promise<BookingListRow[]> {
  const params: unknown[] = [];
  let where = "true";
  if (opts.status && (BOOKING_STATUSES as readonly string[]).includes(opts.status)) { params.push(opts.status); where += ` and b.status = $${params.length}`; }
  if (opts.categoryId) { params.push(opts.categoryId); where += ` and b.category_id = $${params.length}`; }
  const q = opts.search?.trim();
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
    const p = `$${params.length}`;
    where += ` and (b.title ilike ${p} or c.name ilike ${p} or coalesce(c.name2,'') ilike ${p} or coalesce(c.company,'') ilike ${p})`;
  }
  const rows = await query<BookingRow & { c_name: string | null; c_name2: string | null; category_name: string | null }>(
    `select b.*, c.name c_name, c.name2 c_name2, cat.name category_name
     from bookings b left join clients c on c.id = b.client_id left join categories cat on cat.id = b.category_id
     where ${where} order by b.created_at desc, b.id desc`,
    params,
  );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [events, docs] = await Promise.all([
    query<{ booking_id: number; event_date: string }>("select booking_id, event_date from booking_events where booking_id = any($1::int[]) and event_date is not null", [ids]),
    listDocuments({ bookingIds: ids }),
  ]);
  const today = todayKL();
  return rows.map((b) => {
    const dates = events.filter((e) => e.booking_id === b.id).map((e) => e.event_date).sort();
    const nextEventDate = dates.find((d) => d >= today) ?? dates[dates.length - 1] ?? null;
    const fin = bookingFinancials(docs.filter((d) => d.bookingId === b.id));
    return {
      id: b.id, title: b.title, status: b.status, clientId: b.client_id,
      clientName: b.c_name ? clientDisplayName({ name: b.c_name, name2: b.c_name2 }) : "",
      categoryId: b.category_id, categoryName: b.category_name, hasAlbum: b.has_album,
      nextEventDate, dueDate: b.due_date, dueTime: b.due_time,
      progress: progress(mapChecklist(b.checklist), b.has_album), ...fin,
    };
  });
}

export async function listBookingOptions(): Promise<{ id: number; label: string }[]> {
  const rows = await query<{ id: number; title: string; status: string }>(
    "select id, title, status from bookings order by (status in ('closed','cancelled')), id desc limit 300",
  );
  return rows.map((r) => ({ id: r.id, label: r.title }));
}

/** Client, category and dated events to prefill a new quote/invoice for a booking. */
export async function getBookingPrefill(bookingId: number) {
  const b = await getBooking(bookingId);
  if (!b) return null;
  return {
    bookingId: b.id, clientId: b.clientId, categoryId: b.categoryId,
    events: b.events.filter((e) => e.eventDate).map((e) => ({
      label: e.label, eventDate: e.eventDate!, startTime: e.startTime ?? "", endTime: e.endTime ?? "", venue: e.venue,
    })),
  };
}

/* ------------------------------- writing -------------------------------- */

async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function saveBooking(bookingId: number | null, raw: unknown): Promise<{ id: number }> {
  const d = parseBookingInput(raw);
  return tx(async (c) => {
    let bid = bookingId;
    if (bid == null) {
      const r = await c.query<{ id: number }>(
        `insert into bookings (client_id, category_id, title, status, has_album, amendment_rounds, due_date, due_time, notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
        [d.clientId, d.categoryId, d.title, d.status, d.hasAlbum, d.amendmentRounds, d.dueDate, d.dueTime, d.notes],
      );
      bid = r.rows[0].id;
    } else {
      const r = await c.query(
        `update bookings set client_id=$2, category_id=$3, title=$4, status=$5, has_album=$6, amendment_rounds=$7,
           due_date=$8, due_time=$9, notes=$10, updated_at=now() where id=$1`,
        [bid, d.clientId, d.categoryId, d.title, d.status, d.hasAlbum, d.amendmentRounds, d.dueDate, d.dueTime, d.notes],
      );
      if (!r.rowCount) throw new DocError("Booking not found.");
      await c.query("delete from booking_events where booking_id = $1", [bid]);
    }
    let pos = 0;
    for (const e of d.events)
      await c.query(
        `insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew, notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [bid, pos++, e.label, e.eventDate, e.startTime, e.endTime, e.venue, e.crew, e.notes],
      );
    return { id: bid };
  });
}

export async function toggleChecklistStep(bookingId: number, key: string, value: boolean): Promise<void> {
  if (!isStepKey(key)) throw new DocError("Unknown checklist step.");
  const r = value
    ? await query("update bookings set checklist = jsonb_set(coalesce(checklist,'{}'::jsonb), array[$2]::text[], 'true'::jsonb, true), updated_at = now() where id = $1 returning id", [bookingId, key])
    : await query("update bookings set checklist = coalesce(checklist,'{}'::jsonb) - $2::text, updated_at = now() where id = $1 returning id", [bookingId, key]);
  if (!r.length) throw new DocError("Booking not found.");
}

/** Documents are kept (booking_id set to null by the FK). */
export async function deleteBooking(bookingId: number): Promise<void> {
  await query("delete from bookings where id = $1", [bookingId]);
}
