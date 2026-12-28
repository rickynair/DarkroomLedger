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

import { ALBUM_STATUSES, type AlbumStatus } from "./album";
export { ALBUM_LABELS, ALBUM_STATUSES, type AlbumStatus } from "./album";

const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);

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
  followUpDate: optDate,
  /** Optional payment plan: deposit share (1-99 %), when the deposit and the balance are due. All empty = no plan. */
  depositPercent: z.number().min(1).max(99).nullable().optional().transform((v) => v ?? null),
  depositDue: optDate,
  balanceDue: optDate,
  /** What the owner expects to charge (the short form's "How much"). Not money received; invoices stay the source of truth. */
  expectedAmount: z.number().min(0).max(100000000).nullable().optional().transform((v) => (v ? v : null)),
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
  delivered_date: string | null; gallery_url: string; album_status: AlbumStatus; album_notes: string; follow_up_date: string | null;
  deposit_percent: string | null; deposit_due: string | null; balance_due: string | null; expected_amount: string | null;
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
  deliveredDate: string | null; galleryUrl: string; albumStatus: AlbumStatus; albumNotes: string; followUpDate: string | null;
  depositPercent: number | null; depositDue: string | null; balanceDue: string | null; expectedAmount: number | null;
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
    deliveredDate: b.delivered_date, galleryUrl: b.gallery_url, albumStatus: b.album_status, albumNotes: b.album_notes, followUpDate: b.follow_up_date,
    depositPercent: b.deposit_percent == null ? null : Number(b.deposit_percent), depositDue: b.deposit_due, balanceDue: b.balance_due,
    expectedAmount: b.expected_amount == null ? null : Number(b.expected_amount),
  };
}

export type BookingListRow = {
  id: number; title: string; status: BookingStatus; clientId: number | null; clientName: string;
  categoryId: number | null; categoryName: string | null; hasAlbum: boolean;
  nextEventDate: string | null; dueDate: string | null; dueTime: "" | "AM" | "PM";
  progress: ReturnType<typeof progress>; invoiced: number; paid: number; balance: number;
  deliveredDate: string | null; albumStatus: AlbumStatus; followUpDate: string | null; expectedAmount: number | null;
  /** shot/editing with a delivery due date in the past or within the next 7 days */
  awaitingDelivery: boolean; deliveryOverdue: boolean;
  /** enquiry whose follow-up date has arrived */
  followUpDue: boolean;
};

/** Delivery/follow-up flags for one booking (pure, so lists and Home agree). */
export function deliveryFlags(b: { status: string; dueDate: string | null; followUpDate: string | null }, today: string) {
  const end = new Date(`${today}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 7);
  const weekEnd = end.toISOString().slice(0, 10);
  const inFlight = b.status === "shot" || b.status === "editing";
  return {
    awaitingDelivery: inFlight && !!b.dueDate && b.dueDate <= weekEnd,
    deliveryOverdue: inFlight && !!b.dueDate && b.dueDate < today,
    followUpDue: b.status === "enquiry" && !!b.followUpDate && b.followUpDate <= today,
  };
}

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
      deliveredDate: b.delivered_date, albumStatus: b.album_status, followUpDate: b.follow_up_date,
      expectedAmount: b.expected_amount == null ? null : Number(b.expected_amount),
      ...deliveryFlags({ status: b.status, dueDate: b.due_date, followUpDate: b.follow_up_date }, today),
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
  // The job remembers its package as the first notes line; use it only if it is still in the catalogue under that name.
  const pkgName = /^Package: (.+)/.exec(b.notes)?.[1].trim();
  const pkg = pkgName && b.categoryId
    ? await queryOne<{ id: number; name: string; inclusions: unknown }>(
        "select id, name, inclusions from catalog_items where category_id = $1 and kind = 'package' and active and name = $2 order by sort, id limit 1", [b.categoryId, pkgName])
    : null;
  return {
    package: pkg ? { id: pkg.id, name: pkg.name, inclusions: Array.isArray(pkg.inclusions) ? (pkg.inclusions as unknown[]).map(String) : [] } : null,
    bookingId: b.id, clientId: b.clientId, categoryId: b.categoryId,
    expectedAmount: b.expectedAmount, title: b.title,
    schedule: b.depositPercent ? { percent: b.depositPercent, depositDue: b.depositDue, balanceDue: b.balanceDue } : null,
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

/** `newClient` (new bookings only) is created in the same transaction, so a rejected booking leaves no stray client. */
export async function saveBooking(bookingId: number | null, raw: unknown, newClient?: { name: string; phone: string }): Promise<{ id: number }> {
  const d = parseBookingInput(raw);
  return tx(async (c) => {
    let bid = bookingId;
    if (bid == null && newClient) {
      // A name that is already on file is that client, not a second one.
      const same = await c.query<{ id: number }>(
        `select id from clients where kind = 'own'
         and lower($1) in (lower(trim(name)), lower(trim(name) || coalesce(' & ' || nullif(trim(name2), ''), ''))) order by id limit 1`, [newClient.name]);
      const r = same.rows.length ? same
        : await c.query<{ id: number }>("insert into clients (kind, name, phone) values ('own', $1, $2) returning id", [newClient.name, newClient.phone || null]);
      d.clientId = r.rows[0].id;
    }
    if (bid == null) {
      const r = await c.query<{ id: number }>(
        `insert into bookings (client_id, category_id, title, status, has_album, amendment_rounds, due_date, due_time, notes, follow_up_date, delivered_date)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, case when $4 = 'delivered' then $11::date end) returning id`,
        [d.clientId, d.categoryId, d.title, d.status, d.hasAlbum, d.amendmentRounds, d.dueDate, d.dueTime, d.notes, d.followUpDate, todayKL()],
      );
      bid = r.rows[0].id;
      await c.query("update bookings set deposit_percent=$2, deposit_due=$3, balance_due=$4, expected_amount=$5 where id=$1", [bid, d.depositPercent, d.depositDue, d.balanceDue, d.expectedAmount]);
    } else {
      const r = await c.query(
        `update bookings set client_id=$2, category_id=$3, title=$4, status=$5, has_album=$6, amendment_rounds=$7,
           due_date=$8, due_time=$9, notes=$10, follow_up_date=$11,
           delivered_date = case when $5 = 'delivered' and delivered_date is null then $12::date else delivered_date end,
           updated_at=now() where id=$1`,
        [bid, d.clientId, d.categoryId, d.title, d.status, d.hasAlbum, d.amendmentRounds, d.dueDate, d.dueTime, d.notes, d.followUpDate, todayKL()],
      );
      if (!r.rowCount) throw new DocError("Booking not found.");
      await c.query("update bookings set deposit_percent=$2, deposit_due=$3, balance_due=$4, expected_amount=$5 where id=$1", [bid, d.depositPercent, d.depositDue, d.balanceDue, d.expectedAmount]);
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

/* --------------------------- delivery & album --------------------------- */

/** Gallery links must be web links (the card makes them tappable); a bare "gallery.example/x" gets https://. */
export function normaliseGalleryUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^/\s]+:\d+(\/|$)/.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
    return u.toString();
  } catch {
    throw new DocError("Enter the gallery link as a web address, like https://pic-time.com/your-gallery.");
  }
}

export async function setAlbumStatus(bookingId: number, status: string): Promise<void> {
  if (!(ALBUM_STATUSES as readonly string[]).includes(status)) throw new DocError("Unknown album status.");
  const res = await query("update bookings set album_status=$2, updated_at=now() where id=$1 returning id", [bookingId, status]);
  if (!res.length) throw new DocError("Booking not found.");
}

/* ----------------------- one section at a time -------------------------- */
// Each writes only its own columns, so saving one section from a page opened earlier can't wipe another.

const parse = <T extends z.ZodType>(schema: T, raw: unknown): z.output<T> => {
  const r = schema.safeParse(raw);
  if (!r.success) throw new DocError(friendlyIssue(r.error.issues[0]));
  return r.data;
};
const found = (rows: unknown[]) => { if (!rows.length) throw new DocError("Booking not found."); };
const shape = bookingInputSchema.shape;

const whenSchema = z.object({
  /** Ids of the days the form was opened with. */
  known: z.array(z.number().int()),
  events: z.array(z.object({
    /** Set for a day that already exists: it is updated in place and keeps its position (calendar link) and event notes. */
    id,
    label: z.string().trim().max(120).default(""),
    eventDate: optDate,
    startTime: optTime,
    endTime: optTime,
    venue: z.string().trim().max(300).default(""),
    crew: z.string().trim().max(300).default(""),
  })).max(50),
});

/** When & where: the shoot days, and nothing else. */
export async function saveWhen(bookingId: number, raw: unknown): Promise<void> {
  const { events, known } = parse(whenSchema, raw);
  events.forEach((e, n) => {
    if (e.startTime && e.endTime && mins(e.endTime) <= mins(e.startTime)) throw new DocError(`Day ${n + 1}: end time must be after the start time.`);
  });
  await tx(async (c) => {
    found((await c.query("update bookings set updated_at=now() where id=$1 returning id", [bookingId])).rows);
    const have = (await c.query<{ id: number; position: number }>("select id, position from booking_events where booking_id=$1", [bookingId])).rows;
    const mine = new Set(have.map((r) => r.id));
    // Days added, removed or recreated elsewhere since the form was opened: saving would delete them.
    if (known.length !== mine.size || !known.every((id) => mine.has(id))) throw new DocError("This job changed since you opened it. Reload the page and try again.");
    const keep = events.flatMap((e) => (e.id && mine.has(e.id) ? [e.id] : []));
    await c.query("delete from booking_events where booking_id=$1 and not (id = any($2::int[]))", [bookingId, keep]);
    let pos = have.reduce((m, r) => Math.max(m, r.position + 1), 0);
    for (const e of events) {
      const v = [e.label, e.eventDate, e.startTime, e.endTime, e.venue, e.crew];
      if (e.id && mine.has(e.id))
        await c.query("update booking_events set label=$3, event_date=$4, start_time=$5, end_time=$6, venue=$7, crew=$8 where id=$2 and booking_id=$1", [bookingId, e.id, ...v]);
      else if (e.eventDate || e.label || e.venue || e.crew || e.startTime || e.endTime)
        await c.query("insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew) values ($1,$2,$3,$4,$5,$6,$7,$8)", [bookingId, pos++, ...v]);
    }
  });
}

const moneySchema = z.object({ expectedAmount: shape.expectedAmount, depositPercent: shape.depositPercent, depositDue: optDate, balanceDue: optDate });

export async function saveMoney(bookingId: number, raw: unknown): Promise<void> {
  const d = parse(moneySchema, raw);
  found(await query("update bookings set expected_amount=$2, deposit_percent=$3, deposit_due=$4, balance_due=$5, updated_at=now() where id=$1 returning id",
    [bookingId, d.expectedAmount, d.depositPercent, d.depositDue, d.balanceDue]));
}

const deliverySchema = z.object({
  dueDate: optDate,
  dueTime: shape.dueTime,
  deliveredDate: optDate,
  galleryUrl: z.string().trim().max(500).default(""),
  hasAlbum: z.boolean(),
  amendmentRounds: shape.amendmentRounds,
  albumNotes: z.string().trim().max(2000).default(""),
});

export async function saveDeliveryDetails(bookingId: number, raw: unknown): Promise<void> {
  const d = parse(deliverySchema, raw);
  const url = normaliseGalleryUrl(d.galleryUrl);
  found(await query(
    "update bookings set due_date=$2, due_time=$3, delivered_date=$4, gallery_url=$5, has_album=$6, amendment_rounds=$7, album_notes=$8, updated_at=now() where id=$1 returning id",
    [bookingId, d.dueDate, d.dueTime, d.deliveredDate, url, d.hasAlbum, d.amendmentRounds, d.albumNotes]));
}

export async function saveNotes(bookingId: number, notes: unknown): Promise<void> {
  found(await query("update bookings set notes=$2, updated_at=now() where id=$1 returning id", [bookingId, parse(shape.notes, notes)]));
}

export async function saveFollowUp(bookingId: number, date: unknown): Promise<void> {
  found(await query("update bookings set follow_up_date=$2, updated_at=now() where id=$1 returning id", [bookingId, parse(optDate, date)]));
}

/* ------------------------- one-tap, with undo ---------------------------- */

const stageSchema = z.object({ status: z.enum(BOOKING_STATUSES), deliveredDate: optDate });
export type StageSnapshot = z.output<typeof stageSchema>;

/** Status (and the delivered date that goes with it) before a change, so Undo can put both back exactly. */
async function changeStage(bookingId: number, sql: string, params: unknown[] = []): Promise<StageSnapshot> {
  return tx(async (c) => {
    const r = await c.query<{ status: BookingStatus; delivered_date: string | null }>("select status, delivered_date from bookings where id=$1 for update", [bookingId]);
    found(r.rows);
    await c.query(`update bookings set ${sql}, updated_at=now() where id=$1`, [bookingId, ...params]);
    return { status: r.rows[0].status, deliveredDate: r.rows[0].delivered_date };
  });
}

/** "Photos delivered" on: delivered today (an earlier date is kept). Off: back to editing with no delivered date. */
export const setDelivered = (bookingId: number, on: boolean) =>
  on ? changeStage(bookingId, "status='delivered', delivered_date=coalesce(delivered_date, $2::date)", [todayKL()])
    : changeStage(bookingId, "status='editing', delivered_date=null");

export const cancelBooking = (bookingId: number) => changeStage(bookingId, "status='cancelled'");

export async function restoreStage(bookingId: number, raw: unknown): Promise<void> {
  const d = parse(stageSchema, raw);
  await changeStage(bookingId, "status=$2, delivered_date=$3::date", [d.status, d.deliveredDate]);
}

/** A new confirmed job with the same client, category, title, venue, crew and amount: no dates, documents, checklist, costs or delivery. */
export async function duplicateBooking(bookingId: number): Promise<number> {
  return tx(async (c) => {
    const r = await c.query<{ id: number }>(
      `insert into bookings (client_id, category_id, title, status, has_album, amendment_rounds, expected_amount, notes)
       select client_id, category_id, title, 'confirmed', has_album, amendment_rounds, expected_amount,
              coalesce(substring(notes from '^Package: [^\\n]*'), '') from bookings where id=$1 returning id`, [bookingId]);
    found(r.rows);
    await c.query(
      `insert into booking_events (booking_id, position, label, venue, crew)
       select $2, position, label, venue, crew from booking_events where booking_id=$1 and (venue <> '' or crew <> '' or label <> '') order by position, id`,
      [bookingId, r.rows[0].id]);
    return r.rows[0].id;
  });
}
