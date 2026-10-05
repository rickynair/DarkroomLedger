import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, query, queryOne } from "./db";
import { computeTotals, round2, stageAmount } from "./money";
import { invoiceStatus } from "./status";
import { todayKL } from "./dates";
import { clientDisplayName, type Client } from "./clients";
import { depositSchedule } from "./depositSchedule";

export type DocType = "invoice" | "quote";
export type QuoteStatus = "draft" | "sent" | "accepted" | "declined";

/** User-facing validation/business-rule failure (safe to show in the UI). */
export class DocError extends Error {}

const num = (v: unknown) => Number(v ?? 0);
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Today in Malaysia time as YYYY-MM-DD. */
export function todayStr() {
  return todayKL();
}
export function addDaysStr(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

export type StageAllocation = {
  id: number;
  amount: number;
  paid: number;
  outstanding: number;
};

/**
 * Allocate payments to stages (pure).
 * - payments with a stageId go to that stage first (any excess over the stage amount spills over);
 * - unassigned payments (and spill-over) fill the earliest stages in the order given.
 * `stages` must already be in schedule order.
 */
export function allocatePayments(
  stages: { id: number; amount: number }[],
  payments: { stageId: number | null; amount: number }[],
): { stages: StageAllocation[]; unallocated: number } {
  const paid = new Map<number, number>(stages.map((s) => [s.id, 0]));
  const amt = new Map(stages.map((s) => [s.id, s.amount]));
  let pooled = 0;
  for (const p of payments) {
    if (p.stageId != null && paid.has(p.stageId)) {
      const room = round2(amt.get(p.stageId)! - paid.get(p.stageId)!);
      const apply = Math.max(0, Math.min(room, p.amount));
      paid.set(p.stageId, round2(paid.get(p.stageId)! + apply));
      pooled = round2(pooled + (p.amount - apply));
    } else pooled = round2(pooled + p.amount);
  }
  for (const s of stages) {
    if (pooled <= 0) break;
    const room = round2(s.amount - paid.get(s.id)!);
    const take = Math.max(0, Math.min(room, pooled));
    paid.set(s.id, round2(paid.get(s.id)! + take));
    pooled = round2(pooled - take);
  }
  return {
    stages: stages.map((s) => ({
      id: s.id,
      amount: s.amount,
      paid: paid.get(s.id)!,
      outstanding: round2(s.amount - paid.get(s.id)!),
    })),
    unallocated: pooled,
  };
}

/** Returns a message when the payment stages do not add up to the total (tolerance 0.01). */
export function stageSumProblem(
  total: number,
  stages: { amount_type: "percent" | "amount"; amount_value: number | string }[],
): string | null {
  if (!stages.length || total <= 0) return null;
  const sum = round2(stages.reduce((s, st) => s + stageAmount(total, st), 0));
  if (Math.abs(sum - total) > 0.01 + 1e-9)
    return `Payment stages add up to RM ${sum.toFixed(2)} but the invoice total is RM ${total.toFixed(2)}. Adjust the stages so they match.`;
  return null;
}

export function formatNumber(prefix: "INV" | "QUO", n: number) {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Input validation                                                    */
/* ------------------------------------------------------------------ */

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
const optDate = z.union([z.literal(""), dateStr]).nullable().optional().transform((v) => v || null);
const optTime = z
  .union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/, "Enter a valid time")])
  .nullable()
  .optional()
  .transform((v) => v || null);
const money = (label: string) => z.coerce.number({ error: `${label} must be a number` }).finite();

export const documentInputSchema = z.object({
  clientId: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
  categoryId: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
  bookingId: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
  issueDate: dateStr,
  dueDate: optDate,
  events: z
    .array(
      z.object({
        label: z.string().trim().max(120).default(""),
        eventDate: dateStr,
        startTime: optTime,
        endTime: optTime,
        venue: z.string().trim().max(300).default(""),
      }),
    )
    .max(50),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "Each line item needs a description").max(500),
        qty: money("Quantity").gt(0, "Quantity must be greater than 0"),
        rate: money("Rate").min(0, "Rate cannot be negative"),
        inclusions: z.array(z.string().trim().max(300)).max(60).default([]),
        catalogItemId: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
        customised: z.boolean().optional().default(false),
      }),
    )
    .min(1, "Add at least one line item")
    .max(100),
  discountType: z.enum(["percent", "amount"]),
  discountValue: money("Discount").min(0, "Discount cannot be negative"),
  taxEnabled: z.boolean(),
  taxRate: money("Tax rate").min(0).max(100, "Tax rate must be 0-100%"),
  notes: z.string().max(4000).default(""),
  termsText: z.string().max(20000).default(""),
  stages: z
    .array(
      z.object({
        id: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
        label: z.string().trim().min(1, "Each payment stage needs a label").max(120),
        amountType: z.enum(["percent", "amount"]),
        amountValue: money("Stage amount").gt(0, "Stage amounts must be greater than 0"),
        dueDate: optDate,
      }),
    )
    .max(12)
    .default([]),
});
export type DocumentInput = z.infer<typeof documentInputSchema>;

const FIELD_LABEL: Record<string, string> = {
  clientId: "client", categoryId: "category", issueDate: "issue date", dueDate: "due date",
  discountValue: "discount", discountType: "discount type", taxRate: "tax rate", taxEnabled: "tax setting",
  notes: "notes", termsText: "terms",
  label: "label", eventDate: "date", startTime: "start time", endTime: "end time", venue: "venue",
  description: "description", qty: "quantity", rate: "rate", inclusions: "inclusions",
  amountValue: "amount", amountType: "amount type",
  crew: "crew", title: "title", status: "status", amendmentRounds: "amendment rounds", dueTime: "due time (AM/PM)", bookingId: "booking",
};
const DATE_FIELDS = new Set(["issueDate", "dueDate", "eventDate"]);
const TIME_FIELDS = new Set(["startTime", "endTime"]);

/** Turn a zod issue into a short, human message (no raw paths or zod wording). */
export function friendlyIssue(issue: z.core.$ZodIssue): string {
  const i = issue as unknown as {
    code: string; path: (string | number)[]; origin?: string; maximum?: number | bigint;
    minimum?: number | bigint; inclusive?: boolean; format?: string;
  };
  const [group, idx, key] = i.path as [string, number, string];
  const nested = typeof idx === "number";
  const field = nested ? key : String(group);
  const prefix = !nested ? "" : group === "items" ? `Line ${idx + 1}` : group === "events" ? `Event ${idx + 1}` : group === "stages" ? `Stage ${idx + 1}` : `Entry ${idx + 1}`;
  const name = FIELD_LABEL[field] ?? field;
  const say = (pred: string) => (prefix ? `${prefix}: ${name} ${pred}` : `${name.charAt(0).toUpperCase()}${name.slice(1)} ${pred}`);

  if (!nested && group === "items" && i.code === "too_small") return "Add at least one line item.";
  if (!nested && group === "items" && i.code === "too_big") return "Too many line items (max 100).";
  if (!nested && (group === "events" || group === "stages") && i.code === "too_big")
    return `Too many ${group === "events" ? "event dates" : "payment stages"} (max ${i.maximum}).`;

  if (DATE_FIELDS.has(field) && (i.code === "invalid_type" || i.code === "invalid_format" || i.code === "too_small"))
    return prefix ? `${prefix}: please choose a date` : `Please choose a valid ${name}`;
  if (TIME_FIELDS.has(field)) return `${prefix}: please enter a valid ${name}`;

  switch (i.code) {
    case "invalid_type":
      return i.origin === "number" || ["qty", "rate", "discountValue", "taxRate", "amountValue"].includes(field)
        ? say("must be a number") : say("is not valid");
    case "too_big":
      if (i.origin === "string") return say(`is too long (max ${i.maximum} characters)`);
      if (i.origin === "array") return say(`has too many entries (max ${i.maximum})`);
      if (field === "taxRate") return "Tax rate must be 0-100%.";
      return say(`must be at most ${i.maximum}`);
    case "too_small":
      if (i.origin === "string") return say("is required");
      if (i.origin === "number") {
        if (i.inclusive === false && Number(i.minimum) === 0) return say("must be greater than 0");
        if (Number(i.minimum) === 0) return say("cannot be negative");
        return say(`must be at least ${i.minimum}`);
      }
      return say("is required");
    default:
      return say("is not valid");
  }
}

const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function parseDocumentInput(raw: unknown): DocumentInput {
  const r = documentInputSchema.safeParse(raw);
  if (!r.success) throw new DocError(friendlyIssue(r.error.issues[0]));
  const d = r.data;
  if (d.discountType === "percent" && d.discountValue > 100) throw new DocError("Discount cannot exceed 100%.");
  d.stages.forEach((s, n) => {
    if (s.amountType === "percent" && s.amountValue > 100) throw new DocError(`Stage ${n + 1}: percentage cannot exceed 100%.`);
  });
  d.events.forEach((e, n) => {
    if (e.startTime && e.endTime && hm(e.endTime) <= hm(e.startTime))
      throw new DocError(`Event ${n + 1}: end time must be after the start time.`);
  });
  if (d.dueDate && d.dueDate < d.issueDate) throw new DocError("The due date cannot be before the issue date.");
  return d;
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

type DocRow = {
  id: number;
  doc_type: DocType;
  number: string;
  status: string;
  client_id: number | null;
  category_id: number | null;
  booking_id: number | null;
  issue_date: string;
  due_date: string | null;
  discount_type: "percent" | "amount";
  discount_value: string;
  tax_enabled: boolean;
  tax_rate: string;
  notes: string;
  terms_text: string;
  converted_from_id: number | null;
  converted_to_id: number | null;
  created_at: Date;
  sent_at: Date | null;
  last_reminded_at: Date | null;
  reminder_count: number;
};
type ItemRow = { id: number; document_id: number; position: number; description: string; qty: string; rate: string; inclusions: unknown; catalog_item_id: number | null; customised: boolean };
type StageRowDb = { id: number; document_id: number; position: number; label: string; amount_type: "percent" | "amount"; amount_value: string; due_date: string | null; issued: boolean; last_reminded_at: Date | null; reminder_count: number };
type PaymentRowDb = { id: number; document_id: number; stage_id: number | null; paid_date: string; amount: string; method: string; note: string };
type EventRowDb = { id: number; document_id: number; label: string; event_date: string; start_time: string | null; end_time: string | null; venue: string };

export type DocEvent = { id: number; label: string; eventDate: string; startTime: string | null; endTime: string | null; venue: string };
export type DocItem = { id: number; position: number; description: string; qty: number; rate: number; amount: number; inclusions: string[]; catalogItemId: number | null; customised: boolean };
export type DocStage = {
  id: number; position: number; label: string; amountType: "percent" | "amount"; amountValue: number;
  dueDate: string | null; issued: boolean; amount: number; paid: number; outstanding: number;
  lastRemindedAt: Date | null; reminderCount: number;
};
export type DocPayment = { id: number; stageId: number | null; paidDate: string; amount: number; method: string; note: string };
export type DocTotals = ReturnType<typeof computeTotals>;

const mapItem = (r: ItemRow): DocItem => ({
  id: r.id, position: r.position, description: r.description, qty: num(r.qty), rate: num(r.rate),
  amount: round2(num(r.qty) * num(r.rate)),
  inclusions: Array.isArray(r.inclusions) ? (r.inclusions as unknown[]).map(String) : [],
  catalogItemId: r.catalog_item_id, customised: r.customised,
});

function summarize(d: DocRow, itemRows: ItemRow[], stageRows: StageRowDb[], payRows: PaymentRowDb[]) {
  const items = itemRows.map(mapItem);
  const totals = computeTotals({
    items, discountType: d.discount_type, discountValue: num(d.discount_value),
    taxEnabled: d.tax_enabled, taxRate: num(d.tax_rate),
  });
  const payments: DocPayment[] = payRows.map((p) => ({
    id: p.id, stageId: p.stage_id, paidDate: p.paid_date, amount: num(p.amount), method: p.method, note: p.note,
  }));
  const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const balance = round2(totals.total - paid);
  const sorted = [...stageRows].sort((a, b) => a.position - b.position || a.id - b.id);
  const computed = sorted.map((s) => ({
    s, amount: stageAmount(totals.total, { amount_type: s.amount_type, amount_value: num(s.amount_value) }),
  }));
  const alloc = allocatePayments(
    computed.map((c) => ({ id: c.s.id, amount: c.amount })),
    payments.map((p) => ({ stageId: p.stageId, amount: p.amount })),
  );
  const stages: DocStage[] = computed.map((c, i) => ({
    id: c.s.id, position: c.s.position, label: c.s.label, amountType: c.s.amount_type,
    amountValue: num(c.s.amount_value), dueDate: c.s.due_date, issued: c.s.issued,
    amount: c.amount, paid: alloc.stages[i].paid, outstanding: alloc.stages[i].outstanding,
    lastRemindedAt: c.s.last_reminded_at, reminderCount: c.s.reminder_count ?? 0,
  }));
  const unpaidDue = stages.filter((s) => s.outstanding > 0 && s.dueDate).map((s) => s.dueDate!).sort();
  const nextDue = unpaidDue[0] ?? d.due_date ?? null;
  const status =
    d.doc_type === "invoice"
      ? d.status === "void" ? "Void" : invoiceStatus({ stored: d.status, total: totals.total, paid, nextDue })
      : cap(d.status);
  return { items, totals, payments, paid, balance, stages, nextDue, status };
}

export type DocumentFull = ReturnType<typeof summarize> & {
  id: number; docType: DocType; number: string; storedStatus: string;
  clientId: number | null; client: Client | null; clientName: string;
  categoryId: number | null; categoryName: string | null;
  bookingId: number | null; bookingTitle: string | null;
  issueDate: string; dueDate: string | null;
  discountType: "percent" | "amount"; discountValue: number; taxEnabled: boolean; taxRate: number;
  notes: string; termsText: string;
  convertedFromId: number | null; convertedToId: number | null;
  convertedFromNumber: string | null; convertedToNumber: string | null;
  createdAt: Date; events: DocEvent[];
  sentAt: Date | null; lastRemindedAt: Date | null; reminderCount: number;
};

export async function getDocument(id: number): Promise<DocumentFull | null> {
  if (!Number.isInteger(id)) return null;
  const d = await queryOne<DocRow>("select * from documents where id = $1", [id]);
  if (!d) return null;
  const [itemRows, stageRows, payRows, eventRows, client, cat, links, booking] = await Promise.all([
    query<ItemRow>("select * from document_items where document_id = $1 order by position, id", [id]),
    query<StageRowDb>("select * from payment_stages where document_id = $1 order by position, id", [id]),
    query<PaymentRowDb>("select * from payments where document_id = $1 order by paid_date, id", [id]),
    query<EventRowDb>("select * from document_events where document_id = $1 order by event_date, start_time nulls last, id", [id]),
    d.client_id
      ? queryOne<Client>("select id, name, name2, company, email, phone, address from clients where id = $1", [d.client_id])
      : Promise.resolve(null),
    d.category_id ? queryOne<{ name: string }>("select name from categories where id = $1", [d.category_id]) : Promise.resolve(null),
    query<{ id: number; number: string }>("select id, number from documents where id = any($1::int[])", [
      [d.converted_from_id, d.converted_to_id].filter((x): x is number => x != null),
    ]),
    d.booking_id ? queryOne<{ title: string }>("select title from bookings where id = $1", [d.booking_id]) : Promise.resolve(null),
  ]);
  const s = summarize(d, itemRows, stageRows, payRows);
  return {
    ...s,
    id: d.id, docType: d.doc_type, number: d.number, storedStatus: d.status,
    clientId: d.client_id, client, clientName: client ? clientDisplayName(client) : "",
    categoryId: d.category_id, categoryName: cat?.name ?? null,
    bookingId: d.booking_id, bookingTitle: booking?.title ?? null,
    issueDate: d.issue_date, dueDate: d.due_date,
    discountType: d.discount_type, discountValue: num(d.discount_value),
    taxEnabled: d.tax_enabled, taxRate: num(d.tax_rate), notes: d.notes, termsText: d.terms_text,
    convertedFromId: d.converted_from_id, convertedToId: d.converted_to_id,
    convertedFromNumber: links.find((l) => l.id === d.converted_from_id)?.number ?? null,
    convertedToNumber: links.find((l) => l.id === d.converted_to_id)?.number ?? null,
    createdAt: d.created_at,
    sentAt: d.sent_at, lastRemindedAt: d.last_reminded_at, reminderCount: d.reminder_count ?? 0,
    events: eventRows.map((e) => ({
      id: e.id, label: e.label, eventDate: e.event_date, startTime: hhmm(e.start_time), endTime: hhmm(e.end_time), venue: e.venue,
    })),
  };
}

export type DocumentListRow = {
  bookingId: number | null;
  id: number; docType: DocType; number: string; storedStatus: string; status: string;
  clientId: number | null; clientName: string; categoryId: number | null; categoryName: string | null;
  issueDate: string; dueDate: string | null; nextDue: string | null;
  total: number; paid: number; balance: number; createdAt: Date;
  /** Reminder support: client phone, when it was sent, when/how often we nudged, and the payment stages. */
  clientPhone: string | null; sentAt: Date | null; lastRemindedAt: Date | null; reminderCount: number; stages: DocStage[];
};

export async function listDocuments(opts: {
  type?: DocType;
  categoryId?: number | null;
  bookingIds?: number[];
  status?: string | null;
  search?: string | null;
  clientId?: number | null;
}): Promise<DocumentListRow[]> {
  const params: unknown[] = [];
  let where = "true";
  if (opts.type) { params.push(opts.type); where += ` and d.doc_type = $${params.length}`; }
  if (opts.bookingIds) {
    if (!opts.bookingIds.length) return [];
    params.push(opts.bookingIds); where += ` and d.booking_id = any($${params.length}::int[])`;
  }
  if (opts.categoryId) { params.push(opts.categoryId); where += ` and d.category_id = $${params.length}`; }
  if (opts.clientId) { params.push(opts.clientId); where += ` and d.client_id = $${params.length}`; }
  const q = opts.search?.trim();
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
    where += ` and (d.number ilike $${params.length} or c.name ilike $${params.length} or coalesce(c.name2,'') ilike $${params.length} or coalesce(c.company,'') ilike $${params.length})`;
  }
  const docs = await query<DocRow & { c_name: string | null; c_name2: string | null; c_phone: string | null; category_name: string | null }>(
    `select d.*, c.name c_name, c.name2 c_name2, c.phone c_phone, cat.name category_name
     from documents d left join clients c on c.id = d.client_id left join categories cat on cat.id = d.category_id
     where ${where} order by d.id desc`,
    params,
  );
  if (!docs.length) return [];
  const ids = docs.map((d) => d.id);
  const [items, stages, pays] = await Promise.all([
    query<ItemRow>("select * from document_items where document_id = any($1::int[])", [ids]),
    query<StageRowDb>("select * from payment_stages where document_id = any($1::int[])", [ids]),
    query<PaymentRowDb>("select * from payments where document_id = any($1::int[]) order by paid_date, id", [ids]),
  ]);
  const group = <T extends { document_id: number }>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) (m.get(r.document_id) ?? m.set(r.document_id, []).get(r.document_id)!).push(r);
    return m;
  };
  const gi = group(items), gs = group(stages), gp = group(pays);
  const want = opts.status?.trim().toLowerCase();
  const out: DocumentListRow[] = [];
  for (const d of docs) {
    const s = summarize(d, gi.get(d.id) ?? [], gs.get(d.id) ?? [], gp.get(d.id) ?? []);
    if (want && s.status.toLowerCase() !== want) continue;
    out.push({
      bookingId: d.booking_id, id: d.id, docType: d.doc_type, number: d.number, storedStatus: d.status, status: s.status,
      clientId: d.client_id, clientName: d.c_name ? clientDisplayName({ name: d.c_name, name2: d.c_name2 }) : "",
      categoryId: d.category_id, categoryName: d.category_name,
      issueDate: d.issue_date, dueDate: d.due_date, nextDue: s.nextDue,
      total: s.totals.total, paid: s.paid, balance: s.balance, createdAt: d.created_at,
      clientPhone: d.c_phone, sentAt: d.sent_at, lastRemindedAt: d.last_reminded_at, reminderCount: d.reminder_count ?? 0, stages: s.stages,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */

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

async function nextNumber(c: PoolClient, type: DocType) {
  const r = await c.query<{ value: number }>(
    `insert into counters (key, value) values ($1, 1)
     on conflict (key) do update set value = counters.value + 1 returning value`,
    [type],
  );
  return formatNumber(type === "invoice" ? "INV" : "QUO", r.rows[0].value);
}

async function insertChildren(c: PoolClient, docId: number, d: Pick<DocumentInput, "events" | "items">) {
  for (const e of d.events)
    await c.query(
      "insert into document_events (document_id, label, event_date, start_time, end_time, venue) values ($1,$2,$3,$4,$5,$6)",
      [docId, e.label, e.eventDate, e.startTime, e.endTime, e.venue],
    );
  let pos = 0;
  for (const it of d.items)
    await c.query(
      "insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id, customised) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)",
      [docId, pos++, it.description, it.qty, it.rate, JSON.stringify(it.inclusions.filter(Boolean)), it.catalogItemId, it.customised],
    );
}

async function paidTotal(c: PoolClient, id: number) {
  const r = await c.query<{ s: string }>("select coalesce(sum(amount),0)::text s from payments where document_id = $1", [id]);
  return num(r.rows[0].s);
}

/** Create (id = null) or update a document. Number is allocated atomically on first save. */
export async function saveDocument(type: DocType, id: number | null, raw: unknown): Promise<{ id: number; number: string }> {
  const d = parseDocumentInput(raw);
  const totals = computeTotals({
    items: d.items, discountType: d.discountType, discountValue: d.discountValue,
    taxEnabled: d.taxEnabled, taxRate: d.taxRate,
  });
  const stages = type === "invoice" ? d.stages : [];
  return tx(async (c) => {
    if (d.bookingId != null) {
      const b = await c.query("select 1 from bookings where id = $1", [d.bookingId]);
      if (!b.rowCount) throw new DocError("That booking no longer exists.");
    }
    let docId = id;
    let number: string;
    if (docId == null) {
      number = await nextNumber(c, type);
      const r = await c.query<{ id: number }>(
        `insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date,
           discount_type, discount_value, tax_enabled, tax_rate, notes, terms_text, booking_id)
         values ($1,$2,'draft',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
        [type, number, d.clientId, d.categoryId, d.issueDate, d.dueDate, d.discountType, d.discountValue, d.taxEnabled, d.taxRate, d.notes, d.termsText, d.bookingId],
      );
      docId = r.rows[0].id;
    } else {
      const cur = await c.query<{ doc_type: DocType; status: string; number: string }>(
        "select doc_type, status, number from documents where id = $1 for update", [docId]);
      const row = cur.rows[0];
      if (!row || row.doc_type !== type) throw new DocError("Document not found.");
      if (row.status === "converted") throw new DocError("This quote has been converted to an invoice and can no longer be edited.");
      number = row.number;
      if (type === "invoice") {
        const paid = await paidTotal(c, docId);
        if (totals.total + 0.005 < paid)
          throw new DocError(`The total (RM ${totals.total.toFixed(2)}) cannot be lower than payments already recorded (RM ${paid.toFixed(2)}).`);
        if (row.status !== "draft") {
          const p = stageSumProblem(totals.total, stages.map((s) => ({ amount_type: s.amountType, amount_value: s.amountValue })));
          if (p) throw new DocError(p);
        }
      }
      await c.query(
        `update documents set client_id=$2, category_id=$3, issue_date=$4, due_date=$5, discount_type=$6,
           discount_value=$7, tax_enabled=$8, tax_rate=$9, notes=$10, terms_text=$11, booking_id=$12 where id=$1`,
        [docId, d.clientId, d.categoryId, d.issueDate, d.dueDate, d.discountType, d.discountValue, d.taxEnabled, d.taxRate, d.notes, d.termsText, d.bookingId],
      );
      await c.query("delete from document_events where document_id = $1", [docId]);
      await c.query("delete from document_items where document_id = $1", [docId]);
    }
    await insertChildren(c, docId, d);

    // Sync payment stages, preserving ids (and thus payment links / issued flags) where possible.
    const existing = (await c.query<{ id: number }>("select id from payment_stages where document_id = $1", [docId])).rows.map((r) => r.id);
    const keep = new Set<number>();
    let pos = 0;
    for (const s of stages) {
      if (s.id != null && existing.includes(s.id)) {
        keep.add(s.id);
        await c.query(
          "update payment_stages set position=$2, label=$3, amount_type=$4, amount_value=$5, due_date=$6 where id=$1",
          [s.id, pos++, s.label, s.amountType, s.amountValue, s.dueDate],
        );
      } else {
        await c.query(
          "insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date) values ($1,$2,$3,$4,$5,$6)",
          [docId, pos++, s.label, s.amountType, s.amountValue, s.dueDate],
        );
      }
    }
    const drop = existing.filter((x) => !keep.has(x));
    if (drop.length) await c.query("delete from payment_stages where id = any($1::int[])", [drop]);
    return { id: docId, number };
  });
}

/** Draft -> sent. For invoices, stages (if any) must sum to the total. */
export async function markSent(id: number): Promise<void> {
  const doc = await getDocument(id);
  if (!doc) throw new DocError("Document not found.");
  if (doc.storedStatus !== "draft") throw new DocError("Only drafts can be marked as sent.");
  if (!doc.clientId) throw new DocError("Choose a client before sending.");
  if (!doc.items.length) throw new DocError("Add at least one line item before sending.");
  // A total of exactly RM 0.00 (fully discounted / comped job) may be sent; stage rules don't apply.
  if (doc.docType === "invoice" && doc.totals.total > 0) {
    const p = stageSumProblem(doc.totals.total, doc.stages.map((s) => ({ amount_type: s.amountType, amount_value: s.amountValue })));
    if (p) throw new DocError(p);
  }
  await query("update documents set status = 'sent', sent_at = now() where id = $1 and status = 'draft'", [id]);
}

export async function setQuoteStatus(id: number, status: QuoteStatus): Promise<void> {
  if (!["draft", "sent", "accepted", "declined"].includes(status)) throw new DocError("Invalid status.");
  const doc = await getDocument(id);
  if (!doc || doc.docType !== "quote") throw new DocError("Quote not found.");
  if (doc.storedStatus === "converted") throw new DocError("This quote has already been converted.");
  if (status === "sent" || status === "accepted") await markSentChecks(doc);
  await query("update documents set status = $2::text, sent_at = case when $2::text = 'draft' then null when $2::text = 'sent' then now() else coalesce(sent_at, now()) end where id = $1", [id, status]);
}
async function markSentChecks(doc: DocumentFull) {
  if (!doc.clientId) throw new DocError("Choose a client first.");
  if (!doc.items.length) throw new DocError("Add at least one line item first.");
}

export async function deleteDocument(id: number): Promise<DocType> {
  return tx(async (c) => {
    const r = await c.query<{ doc_type: DocType; status: string }>("select doc_type, status from documents where id = $1 for update", [id]);
    const row = r.rows[0];
    if (!row) throw new DocError("Document not found.");
    if (row.status === "converted") throw new DocError("A converted quote can't be deleted.");
    if (row.status !== "draft" && row.doc_type === "invoice") throw new DocError("Only draft invoices can be deleted.");
    if ((await paidTotal(c, id)) > 0) throw new DocError("This document has payments and can't be deleted.");
    await c.query("delete from documents where id = $1", [id]);
    return row.doc_type;
  });
}

const paymentSchema = z.object({
  paidDate: dateStr,
  amount: z.coerce.number({ error: "Enter an amount" }).finite().gt(0, "Amount must be greater than 0"),
  method: z.string().trim().max(60).default(""),
  note: z.string().trim().max(500).default(""),
  stageId: z.number().int().positive().nullable().optional().transform((v) => v ?? null),
});

export async function recordPayment(docId: number, raw: unknown): Promise<void> {
  const p = paymentSchema.safeParse(raw);
  if (!p.success) throw new DocError(p.error.issues[0].message);
  const v = p.data;
  await tx(async (c) => {
    const r = await c.query("select id, doc_type, status from documents where id = $1 for update", [docId]);
    const row = r.rows[0];
    if (!row || row.doc_type !== "invoice") throw new DocError("Invoice not found.");
    if (row.status === "draft") throw new DocError("Mark the invoice as sent before recording payments.");
    const doc = await getDocumentWith(c, docId);
    if (v.amount > doc.balance + 0.005)
      throw new DocError(`Payment of RM ${v.amount.toFixed(2)} exceeds the outstanding balance of RM ${doc.balance.toFixed(2)}.`);
    if (v.stageId != null) {
      const st = doc.stages.find((s) => s.id === v.stageId);
      if (!st) throw new DocError("That payment stage doesn't belong to this invoice.");
      if (v.amount > st.outstanding + 0.005)
        throw new DocError(`Payment exceeds what is still due on "${st.label}" (RM ${st.outstanding.toFixed(2)}). Leave the stage on Auto to spread it across stages.`);
    }
    await c.query(
      "insert into payments (document_id, stage_id, paid_date, amount, method, note) values ($1,$2,$3,$4,$5,$6)",
      [docId, v.stageId, v.paidDate, v.amount, v.method, v.note],
    );
  });
}

/** Summary computed inside a transaction (same connection, sees locks). */
async function getDocumentWith(c: PoolClient, id: number) {
  const d = (await c.query<DocRow>("select * from documents where id = $1", [id])).rows[0];
  const i = await c.query<ItemRow>("select * from document_items where document_id = $1", [id]);
  const s = await c.query<StageRowDb>("select * from payment_stages where document_id = $1", [id]);
  const p = await c.query<PaymentRowDb>("select * from payments where document_id = $1 order by paid_date, id", [id]);
  return summarize(d, i.rows, s.rows, p.rows);
}

export async function deletePayment(docId: number, paymentId: number): Promise<void> {
  await query("delete from payments where id = $1 and document_id = $2", [paymentId, docId]);
}

export async function issueStage(docId: number, stageId: number): Promise<void> {
  const doc = await getDocument(docId);
  if (!doc || doc.docType !== "invoice") throw new DocError("Invoice not found.");
  if (doc.storedStatus === "draft") throw new DocError("Mark the invoice as sent before issuing stage invoices.");
  if (!doc.stages.some((s) => s.id === stageId)) throw new DocError("Stage not found.");
  await query("update payment_stages set issued = true where id = $1 and document_id = $2", [stageId, docId]);
}

/** Quote -> new draft invoice (copies client, category, events, items, discount, tax, terms). */
export async function convertQuoteToInvoice(quoteId: number): Promise<number> {
  return tx(async (c) => {
    const r = await c.query<DocRow>("select * from documents where id = $1 for update", [quoteId]);
    const q = r.rows[0];
    if (!q || q.doc_type !== "quote") throw new DocError("Quote not found.");
    if (q.status === "converted" || q.converted_to_id) throw new DocError("This quote has already been converted to an invoice.");
    if (q.status === "declined") throw new DocError("A declined quote can't be converted. Reopen it first.");
    const bookingId = q.booking_id ?? (await createBookingForDocument(c, q));
    const number = await nextNumber(c, "invoice");
    const today = todayStr();
    const ins = await c.query<{ id: number }>(
      `insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date,
         discount_type, discount_value, tax_enabled, tax_rate, notes, terms_text, converted_from_id, booking_id)
       values ('invoice',$1,'draft',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [number, q.client_id, q.category_id, today, addDaysStr(today, 14), q.discount_type, q.discount_value, q.tax_enabled, q.tax_rate, q.notes, q.terms_text, quoteId, bookingId],
    );
    const newId = ins.rows[0].id;
    await c.query(
      `insert into document_events (document_id, label, event_date, start_time, end_time, venue)
       select $1, label, event_date, start_time, end_time, venue from document_events where document_id = $2`,
      [newId, quoteId],
    );
    await c.query(
      `insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id, customised)
       select $1, position, description, qty, rate, inclusions, catalog_item_id, customised from document_items where document_id = $2`,
      [newId, quoteId],
    );
    // Deposit-first: pre-fill the payment schedule (editable on the draft, like any manual stages).
    const dd = (await c.query<{ p: number; t: number }>("select default_deposit_percent p, default_payment_terms_days t from business_profile where id = 1")).rows[0];
    const evDates = (await c.query<{ d: string }>("select event_date d from document_events where document_id = $1", [newId])).rows.map((r) => r.d);
    let pos = 0;
    for (const st of depositSchedule({ percent: dd?.p ?? 30, termsDays: dd?.t ?? 7, issueDate: today, eventDates: evDates }))
      await c.query(
        "insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date) values ($1,$2,$3,$4,$5,$6)",
        [newId, pos++, st.label, st.amountType, st.amountValue, st.dueDate],
      );
    await c.query("update documents set status = 'converted', converted_to_id = $2 where id = $1", [quoteId, newId]);
    return newId;
  });
}

/* ------------------------------------------------------------------ */
/* Bookings link                                                       */
/* ------------------------------------------------------------------ */

/** Creates a booking from a document row (client, category, events) and links the document. Runs on the caller's tx. */
async function createBookingForDocument(c: PoolClient, d: { id: number; client_id: number | null; category_id: number | null }): Promise<number> {
  const cl = d.client_id
    ? (await c.query<{ name: string; name2: string | null }>("select name, name2 from clients where id = $1", [d.client_id])).rows[0]
    : null;
  const cat = d.category_id
    ? (await c.query<{ name: string }>("select name from categories where id = $1", [d.category_id])).rows[0]
    : null;
  const title = [cl ? clientDisplayName(cl) : "", cat?.name ?? ""].filter(Boolean).join(" - ") || "New booking";
  const b = await c.query<{ id: number }>(
    "insert into bookings (client_id, category_id, title, status) values ($1,$2,$3,'confirmed') returning id",
    [d.client_id, d.category_id, title],
  );
  const bid = b.rows[0].id;
  await c.query(
    `insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
     select $1, row_number() over (order by event_date, id) - 1, label, event_date, start_time, end_time, venue
     from document_events where document_id = $2`,
    [bid, d.id],
  );
  await c.query("update documents set booking_id = $2 where id = $1", [d.id, bid]);
  return bid;
}

/** "Create booking from this invoice/quote": returns the new booking id. */
export async function createBookingFromDocument(docId: number): Promise<number> {
  return tx(async (c) => {
    const r = await c.query<DocRow>("select * from documents where id = $1 for update", [docId]);
    const d = r.rows[0];
    if (!d) throw new DocError("Document not found.");
    if (d.booking_id) throw new DocError("This document already belongs to a booking.");
    return createBookingForDocument(c, d);
  });
}
