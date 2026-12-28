import { cache } from "react";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, query, queryOne } from "./db";
import { computeTotals, rm, round2, stageAmount } from "./money";
import { invoiceStatus } from "./status";
import { todayKL } from "./dates";
import { clientDisplayName, type Client } from "./clients";
import { depositSchedule, scheduleDueDate } from "./depositSchedule";
import { logAudit } from "./audit";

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
  void_reason: string | null;
  voided_at: Date | null;
  revises_id: number | null;
  parent_id: number | null;
  gig_id: number | null;
  created_at: Date;
  sent_at: Date | null;
  last_reminded_at: Date | null;
  reminder_count: number;
};
type ItemRow = { id: number; document_id: number; position: number; description: string; qty: string; rate: string; inclusions: unknown; catalog_item_id: number | null; customised: boolean };
type StageRowDb = { id: number; document_id: number; position: number; label: string; amount_type: "percent" | "amount"; amount_value: string; due_date: string | null; issued: boolean; last_reminded_at: Date | null; reminder_count: number };
type PaymentRowDb = { id: number; document_id: number; stage_id: number | null; paid_date: string; amount: string; method: string; note: string; deleted_at?: Date | null; deleted_reason?: string | null };
type AdjRowDb = { id: number; document_id: number; adj_date: string; amount: string; reason: string };
type EventRowDb = { id: number; document_id: number; label: string; event_date: string; start_time: string | null; end_time: string | null; venue: string };

export type DocEvent = { id: number; label: string; eventDate: string; startTime: string | null; endTime: string | null; venue: string };
export type DocItem = { id: number; position: number; description: string; qty: number; rate: number; amount: number; inclusions: string[]; catalogItemId: number | null; customised: boolean };
export type DocStage = {
  id: number; position: number; label: string; amountType: "percent" | "amount"; amountValue: number;
  dueDate: string | null; issued: boolean; amount: number; paid: number; outstanding: number;
  lastRemindedAt: Date | null; reminderCount: number;
};
export type DocPayment = { id: number; stageId: number | null; paidDate: string; amount: number; method: string; note: string };
export type DocDeletedPayment = DocPayment & { deletedAt: Date | null; deletedReason: string };
/** A credit / adjustment: `amount` is the credited amount and reduces the balance. */
export type DocAdjustment = { id: number; date: string; amount: number; reason: string };
export type DocTotals = ReturnType<typeof computeTotals>;

const mapItem = (r: ItemRow): DocItem => ({
  id: r.id, position: r.position, description: r.description, qty: num(r.qty), rate: num(r.rate),
  amount: round2(num(r.qty) * num(r.rate)),
  inclusions: Array.isArray(r.inclusions) ? (r.inclusions as unknown[]).map(String) : [],
  catalogItemId: r.catalog_item_id, customised: r.customised,
});

function summarize(d: DocRow, itemRows: ItemRow[], stageRows: StageRowDb[], payRows: PaymentRowDb[], adjRows: AdjRowDb[] = []) {
  const items = itemRows.map(mapItem);
  const totals = computeTotals({
    items, discountType: d.discount_type, discountValue: num(d.discount_value),
    taxEnabled: d.tax_enabled, taxRate: num(d.tax_rate),
  });
  const payments: DocPayment[] = payRows.map((p) => ({
    id: p.id, stageId: p.stage_id, paidDate: p.paid_date, amount: num(p.amount), method: p.method, note: p.note,
  }));
  const adjustments: DocAdjustment[] = adjRows.map((a) => ({ id: a.id, date: a.adj_date, amount: num(a.amount), reason: a.reason }));
  const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const credited = round2(adjustments.reduce((s, a) => s + a.amount, 0));
  const balance = round2(totals.total - paid - credited);
  const sorted = [...stageRows].sort((a, b) => a.position - b.position || a.id - b.id);
  const computed = sorted.map((s) => ({
    s, amount: stageAmount(totals.total, { amount_type: s.amount_type, amount_value: num(s.amount_value) }),
  }));
  const alloc = allocatePayments(
    computed.map((c) => ({ id: c.s.id, amount: c.amount })),
    // credits settle the earliest stages just like unassigned payments do
    [...payments.map((p) => ({ stageId: p.stageId, amount: p.amount })), ...(credited > 0 ? [{ stageId: null, amount: credited }] : [])],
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
      ? d.status === "void" ? "Void"
        : credited > 0 && balance <= 0 && d.status !== "draft" ? "Paid"
        : invoiceStatus({ stored: d.status, total: totals.total, paid: paid + credited, nextDue })
      : cap(d.status);
  // The one due date to show for the whole document: it follows the payment schedule when there is one.
  const shownDue = (d.doc_type === "invoice" ? scheduleDueDate(stages.map((s) => ({ dueDate: s.dueDate, settled: s.outstanding <= 0 }))) : null) ?? d.due_date;
  return { items, totals, payments, adjustments, paid, credited, balance, stages, nextDue, shownDue, status };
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
  voidReason: string | null; voidedAt: Date | null;
  revisesId: number | null; revisesNumber: string | null;
  revisedBy: { id: number; number: string }[];
  parentId: number | null; parentNumber: string | null;
  gigId: number | null; gigName: string | null;
  deletedPayments: DocDeletedPayment[];
  createdAt: Date; events: DocEvent[];
  sentAt: Date | null; lastRemindedAt: Date | null; reminderCount: number;
};

export async function getDocument(id: number): Promise<DocumentFull | null> {
  if (!Number.isInteger(id)) return null;
  const d = await queryOne<DocRow>("select * from documents where id = $1", [id]);
  if (!d) return null;
  const [itemRows, stageRows, payRows, eventRows, client, cat, links, booking, adjRows, delRows, revBy, gig] = await Promise.all([
    query<ItemRow>("select * from document_items where document_id = $1 order by position, id", [id]),
    query<StageRowDb>("select * from payment_stages where document_id = $1 order by position, id", [id]),
    query<PaymentRowDb>("select * from payments where document_id = $1 and deleted_at is null order by paid_date, id", [id]),
    query<EventRowDb>("select * from document_events where document_id = $1 order by event_date, start_time nulls last, id", [id]),
    d.client_id
      ? queryOne<Client>("select id, name, name2, company, email, phone, address, kind from clients where id = $1", [d.client_id])
      : Promise.resolve(null),
    d.category_id ? queryOne<{ name: string }>("select name from categories where id = $1", [d.category_id]) : Promise.resolve(null),
    query<{ id: number; number: string }>("select id, number from documents where id = any($1::int[])", [
      [d.converted_from_id, d.converted_to_id, d.revises_id, d.parent_id].filter((x): x is number => x != null),
    ]),
    d.booking_id ? queryOne<{ title: string }>("select title from bookings where id = $1", [d.booking_id]) : Promise.resolve(null),
    query<AdjRowDb>("select * from document_adjustments where document_id = $1 order by adj_date, id", [id]),
    query<PaymentRowDb>("select * from payments where document_id = $1 and deleted_at is not null order by deleted_at, id", [id]),
    query<{ id: number; number: string }>("select id, number from documents where revises_id = $1 order by id", [id]),
    d.gig_id ? queryOne<{ name: string }>("select name from freelance_gigs where id = $1", [d.gig_id]) : Promise.resolve(null),
  ]);
  const s = summarize(d, itemRows, stageRows, payRows, adjRows);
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
    voidReason: d.void_reason, voidedAt: d.voided_at,
    revisesId: d.revises_id, revisesNumber: links.find((l) => l.id === d.revises_id)?.number ?? null,
    revisedBy: revBy,
    parentId: d.parent_id, parentNumber: links.find((l) => l.id === d.parent_id)?.number ?? null,
    gigId: d.gig_id, gigName: gig?.name ?? null,
    deletedPayments: delRows.map((p) => ({
      id: p.id, stageId: p.stage_id, paidDate: p.paid_date, amount: num(p.amount), method: p.method, note: p.note,
      deletedAt: p.deleted_at ?? null, deletedReason: p.deleted_reason ?? "",
    })),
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
  parentId: number | null; revisesId: number | null; gigId: number | null;
};

export async function listDocuments(opts: {
  type?: DocType;
  categoryId?: number | null;
  bookingIds?: number[];
  ids?: number[];
  status?: string | null;
  search?: string | null;
  clientId?: number | null;
}): Promise<DocumentListRow[]> {
  // Several blocks of one page ask for "every invoice": read them once per page load. A copy, so a caller may sort it.
  if (opts.type && Object.entries(opts).every(([k, v]) => k === "type" || v == null || v === "")) return [...(await allOfType(opts.type))];
  return readDocuments(opts);
}
const allOfType = cache((type: DocType) => readDocuments({ type }));

async function readDocuments(opts: Parameters<typeof listDocuments>[0]): Promise<DocumentListRow[]> {
  const params: unknown[] = [];
  let where = "true";
  if (opts.type) { params.push(opts.type); where += ` and d.doc_type = $${params.length}`; }
  if (opts.bookingIds) {
    if (!opts.bookingIds.length) return [];
    params.push(opts.bookingIds); where += ` and d.booking_id = any($${params.length}::int[])`;
  }
  if (opts.ids) {
    if (!opts.ids.length) return [];
    params.push(opts.ids); where += ` and d.id = any($${params.length}::int[])`;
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
  const [items, stages, pays, adjs] = await Promise.all([
    query<ItemRow>("select * from document_items where document_id = any($1::int[])", [ids]),
    query<StageRowDb>("select * from payment_stages where document_id = any($1::int[])", [ids]),
    query<PaymentRowDb>("select * from payments where document_id = any($1::int[]) and deleted_at is null order by paid_date, id", [ids]),
    query<AdjRowDb>("select * from document_adjustments where document_id = any($1::int[]) order by adj_date, id", [ids]),
  ]);
  const group = <T extends { document_id: number }>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) (m.get(r.document_id) ?? m.set(r.document_id, []).get(r.document_id)!).push(r);
    return m;
  };
  const gi = group(items), gs = group(stages), gp = group(pays), ga = group(adjs);
  const want = opts.status?.trim().toLowerCase();
  const out: DocumentListRow[] = [];
  for (const d of docs) {
    const s = summarize(d, gi.get(d.id) ?? [], gs.get(d.id) ?? [], gp.get(d.id) ?? [], ga.get(d.id) ?? []);
    if (want && s.status.toLowerCase() !== want) continue;
    out.push({
      bookingId: d.booking_id, id: d.id, docType: d.doc_type, number: d.number, storedStatus: d.status, status: s.status,
      clientId: d.client_id, clientName: d.c_name ? clientDisplayName({ name: d.c_name, name2: d.c_name2 }) : "",
      categoryId: d.category_id, categoryName: d.category_name,
      issueDate: d.issue_date, dueDate: d.due_date, nextDue: s.nextDue,
      total: s.totals.total, paid: s.paid, balance: s.balance, createdAt: d.created_at,
      clientPhone: d.c_phone, sentAt: d.sent_at, lastRemindedAt: d.last_reminded_at, reminderCount: d.reminder_count ?? 0, stages: s.stages,
      parentId: d.parent_id, revisesId: d.revises_id, gigId: d.gig_id,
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

const snapshot = (totals: { subtotal: number; discount: number; tax: number; total: number }, items: { description: string; qty: number; rate: number }[]) => ({
  total: totals.total, subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax,
  items: items.map((i) => ({ description: i.description, qty: i.qty, rate: i.rate })),
});
const typeLabel = (t: DocType) => (t === "invoice" ? "invoice" : "quote");

/** Keep a freelance job's paid flag in step with its invoice(s). While a job has a live (sent, not void) invoice, the
 *  invoice's payments are the income; the job's flag just mirrors "fully paid" so lists and filters stay right. */
export async function syncGigPaid(c: PoolClient, docId: number): Promise<void> {
  const g = (await c.query<{ gig_id: number | null }>("select gig_id from documents where id = $1", [docId])).rows[0]?.gig_id;
  if (!g) return;
  const live = (await c.query<{ id: number }>(
    "select id from documents where gig_id = $1 and doc_type = 'invoice' and status not in ('void','draft')", [g])).rows;
  let paid = live.length > 0;
  let last: string | null = null;
  for (const l of live) {
    const d = await getDocumentWith(c, l.id);
    if (d.balance > 0.005) paid = false;
    for (const p of d.payments) if (!last || p.paidDate > last) last = p.paidDate;
  }
  await c.query("update freelance_gigs set paid = $2, paid_date = $3, updated_at = now() where id = $1", [g, paid, paid ? last ?? todayStr() : null]);
}

/** Mark job expenses as billed on this invoice; refuses any that are already billed elsewhere, so nothing is billed twice. */
export async function billExpenses(c: PoolClient, docId: number, ids: number[]): Promise<void> {
  const r = await c.query("update expenses set billed_document_id = $1 where id = any($2::int[]) and billed_document_id is null", [docId, ids]);
  if (r.rowCount !== ids.length) throw new DocError("Some of those expenses have already been billed on an invoice.");
}

async function paidTotal(c: PoolClient, id: number) {
  const r = await c.query<{ s: string }>("select coalesce(sum(amount),0)::text s from payments where document_id = $1 and deleted_at is null", [id]);
  return num(r.rows[0].s);
}

/** Create (id = null) or update a document. Number is allocated atomically on first save. */
export async function saveDocument(type: DocType, id: number | null, raw: unknown, opts: { gigId?: number | null; billExpenseIds?: number[] } = {}): Promise<{ id: number; number: string }> {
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
           discount_type, discount_value, tax_enabled, tax_rate, notes, terms_text, booking_id, gig_id)
         values ($1,$2,'draft',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
        [type, number, d.clientId, d.categoryId, d.issueDate, d.dueDate, d.discountType, d.discountValue, d.taxEnabled, d.taxRate, d.notes, d.termsText, d.bookingId, opts.gigId ?? null],
      );
      docId = r.rows[0].id;
      await logAudit(c, {
        action: "document.created", entityType: "document", entityId: docId, docNumber: number,
        summary: `Created ${typeLabel(type)} ${number} (${rm(totals.total)})`, after: snapshot(totals, d.items),
      });
    } else {
      const cur = await c.query<{ doc_type: DocType; status: string; number: string }>(
        "select doc_type, status, number from documents where id = $1 for update", [docId]);
      const row = cur.rows[0];
      if (!row || row.doc_type !== type) throw new DocError("Document not found.");
      if (row.status === "converted") throw new DocError("This quote has been converted to an invoice and can no longer be edited.");
      if (row.status === "void") throw new DocError(`This ${typeLabel(type)} has been voided and can no longer be edited.`);
      number = row.number;
      const before = await getDocumentWith(c, docId);
      if (type === "invoice") {
        const paid = round2((await paidTotal(c, docId)) + before.credited);
        if (totals.total + 0.005 < paid)
          throw new DocError(`The total (RM ${totals.total.toFixed(2)}) cannot be lower than payments and credits already recorded (RM ${paid.toFixed(2)}).`);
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
      const changed = Math.abs(before.totals.total - totals.total) > 0.004;
      await logAudit(c, {
        action: "document.edited", entityType: "document", entityId: docId, docNumber: number,
        summary: row.status === "draft"
          ? `Edited draft ${number}`
          : `Edited ${row.status} ${typeLabel(type)} ${number}${changed ? `: total ${rm(before.totals.total)} to ${rm(totals.total)}` : " (total unchanged)"}`,
        before: { status: row.status, ...snapshot(before.totals, before.items) }, after: { status: row.status, ...snapshot(totals, d.items) },
      });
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
    if (opts.billExpenseIds?.length) await billExpenses(c, docId, opts.billExpenseIds);
    if (id != null) await syncGigPaid(c, docId); // a changed total can settle or reopen the balance
    return { id: docId, number };
  });
}

/** Draft -> sent. For invoices, stages (if any) must sum to the total.
 *  Sending a revised invoice also voids the original (reason "Replaced by ...") and, when asked, moves its payments over. */
export async function markSent(id: number, opts: { transferPayments?: boolean } = {}): Promise<void> {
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
  await tx(async (c) => {
    const u = await c.query("update documents set status = 'sent', sent_at = now() where id = $1 and status = 'draft'", [id]);
    if (!u.rowCount) throw new DocError("Only drafts can be marked as sent.");
    await logAudit(c, {
      action: "document.sent", entityType: "document", entityId: id, docNumber: doc.number,
      summary: `Marked ${typeLabel(doc.docType)} ${doc.number} as sent (${rm(doc.totals.total)})`,
    });
    if (doc.docType === "invoice" && doc.revisesId) await replaceOriginal(c, doc, !!opts.transferPayments);
    await syncGigPaid(c, id);
  });
}

/** Called when a revision is sent: move payments (optional) then void the original. */
async function replaceOriginal(c: PoolClient, rev: DocumentFull, transfer: boolean) {
  const orig = (await c.query<DocRow>("select * from documents where id = $1 for update", [rev.revisesId])).rows[0];
  if (!orig || orig.status === "void") return;
  const pays = (await c.query<PaymentRowDb>(
    "select * from payments where document_id = $1 and deleted_at is null order by paid_date, id", [orig.id])).rows;
  const sum = round2(pays.reduce((t, p) => t + num(p.amount), 0));
  if (pays.length && !transfer)
    throw new DocError(`${orig.number} has payments of ${rm(sum)}. Tick "Move payments" so they carry over, or remove them first.`);
  if (pays.length) {
    if (sum > rev.totals.total + 0.005)
      throw new DocError(`The payments on ${orig.number} (${rm(sum)}) are more than this revision's total (${rm(rev.totals.total)}). Raise the total first.`);
    // map stage-linked payments onto the same-position stage of the revision, else leave them on Auto
    const origStages = (await c.query<{ id: number }>("select id from payment_stages where document_id = $1 order by position, id", [orig.id])).rows;
    const newStages = (await c.query<{ id: number }>("select id from payment_stages where document_id = $1 order by position, id", [rev.id])).rows;
    for (const p of pays) {
      const idx = origStages.findIndex((s) => s.id === p.stage_id);
      await c.query("update payments set document_id = $2, stage_id = $3 where id = $1", [p.id, rev.id, idx >= 0 ? newStages[idx]?.id ?? null : null]);
    }
    await logAudit(c, {
      action: "payments.moved", entityType: "payment", entityId: null, docNumber: rev.number,
      summary: `Moved ${pays.length} payment${pays.length > 1 ? "s" : ""} (${rm(sum)}) from ${orig.number} to ${rev.number}`,
      before: { document: orig.number }, after: { document: rev.number, payment_ids: pays.map((p) => p.id), amount: sum },
    });
  }
  // add-on invoices follow the live invoice
  await c.query("update documents set parent_id = $2 where parent_id = $1", [orig.id, rev.id]);
  const reason = `Replaced by ${rev.number}`;
  await c.query("update documents set status = 'void', void_reason = $2, voided_at = now() where id = $1", [orig.id, reason]);
  await c.query("update expenses set billed_document_id = $2 where billed_document_id = $1", [orig.id, rev.id]); // the revision carries those lines
  await logAudit(c, {
    action: "document.voided", entityType: "document", entityId: orig.id, docNumber: orig.number,
    summary: `Voided invoice ${orig.number}: ${reason}`, before: { status: orig.status }, after: { status: "void", reason },
  });
}

/** Void a sent invoice (or sent/accepted/declined quote). Final: the record is kept, nothing can be edited or paid. */
export async function voidDocument(id: number, rawReason: unknown): Promise<void> {
  const reason = String(rawReason ?? "").trim();
  if (!reason) throw new DocError("Please give a reason for voiding.");
  if (reason.length > 500) throw new DocError("The reason is too long (max 500 characters).");
  await tx(async (c) => {
    const r = await c.query<DocRow>("select * from documents where id = $1 for update", [id]);
    const d = r.rows[0];
    if (!d) throw new DocError("Document not found.");
    if (d.status === "void") throw new DocError("This document is already void.");
    if (d.status === "draft") throw new DocError("Drafts can be deleted instead of voided.");
    if (d.status === "converted") throw new DocError("This quote was converted to an invoice. Void the invoice instead.");
    const paid = await paidTotal(c, id);
    if (d.doc_type === "invoice" && paid > 0)
      throw new DocError(`${d.number} has payments of ${rm(paid)}. Remove or refund the payments first, then void it.`);
    await c.query("update documents set status = 'void', void_reason = $2, voided_at = now() where id = $1", [id, reason]);
    await logAudit(c, {
      action: "document.voided", entityType: "document", entityId: id, docNumber: d.number,
      summary: `Voided ${typeLabel(d.doc_type)} ${d.number}: ${reason}`, before: { status: d.status }, after: { status: "void", reason },
    });
    await c.query("update expenses set billed_document_id = null where billed_document_id = $1", [id]); // billable again
    await syncGigPaid(c, id);
  });
}

export async function setQuoteStatus(id: number, status: QuoteStatus): Promise<void> {
  if (!["draft", "sent", "accepted", "declined"].includes(status)) throw new DocError("Invalid status.");
  const doc = await getDocument(id);
  if (!doc || doc.docType !== "quote") throw new DocError("Quote not found.");
  if (doc.storedStatus === "converted") throw new DocError("This quote has already been converted.");
  if (doc.storedStatus === "void") throw new DocError("This quote has been voided.");
  if (status === "sent" || status === "accepted") await markSentChecks(doc);
  await query("update documents set status = $2::text, sent_at = case when $2::text = 'draft' then null when $2::text = 'sent' then now() else coalesce(sent_at, now()) end where id = $1", [id, status]);
}
async function markSentChecks(doc: DocumentFull) {
  if (!doc.clientId) throw new DocError("Choose a client first.");
  if (!doc.items.length) throw new DocError("Add at least one line item first.");
}

export async function deleteDocument(id: number): Promise<DocType> {
  return tx(async (c) => {
    const r = await c.query<{ doc_type: DocType; status: string; number: string }>("select doc_type, status, number from documents where id = $1 for update", [id]);
    const row = r.rows[0];
    if (!row) throw new DocError("Document not found.");
    if (row.status === "converted") throw new DocError("A converted quote can't be deleted.");
    if (row.status === "void") throw new DocError("A voided document is kept for your records and can't be deleted.");
    if (row.status !== "draft" && row.doc_type === "invoice") throw new DocError("Only draft invoices can be deleted. To cancel a sent invoice, void it instead.");
    if ((await paidTotal(c, id)) > 0) throw new DocError("This document has payments and can't be deleted.");
    const before = await getDocumentWith(c, id);
    await c.query("delete from documents where id = $1", [id]);
    await logAudit(c, {
      action: "document.deleted", entityType: "document", entityId: id, docNumber: row.number,
      summary: `Deleted ${row.status} ${typeLabel(row.doc_type)} ${row.number}`, before: { status: row.status, ...snapshot(before.totals, before.items) },
    });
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
    const r = await c.query("select id, doc_type, status, number from documents where id = $1 for update", [docId]);
    const row = r.rows[0];
    if (!row || row.doc_type !== "invoice") throw new DocError("Invoice not found.");
    if (row.status === "draft") throw new DocError("Mark the invoice as sent before recording payments.");
    if (row.status === "void") throw new DocError("This invoice is void, so payments can't be recorded on it.");
    const doc = await getDocumentWith(c, docId);
    if (v.amount > doc.balance + 0.005)
      throw new DocError(`Payment of RM ${v.amount.toFixed(2)} exceeds the outstanding balance of RM ${doc.balance.toFixed(2)}.`);
    if (v.stageId != null) {
      const st = doc.stages.find((s) => s.id === v.stageId);
      if (!st) throw new DocError("That payment stage doesn't belong to this invoice.");
      if (v.amount > st.outstanding + 0.005)
        throw new DocError(`Payment exceeds what is still due on "${st.label}" (RM ${st.outstanding.toFixed(2)}). Leave the stage on Auto to spread it across stages.`);
    }
    const ins = await c.query<{ id: number }>(
      "insert into payments (document_id, stage_id, paid_date, amount, method, note) values ($1,$2,$3,$4,$5,$6) returning id",
      [docId, v.stageId, v.paidDate, v.amount, v.method, v.note],
    );
    await logAudit(c, {
      action: "payment.added", entityType: "payment", entityId: ins.rows[0].id, docNumber: row.number,
      summary: `Payment of ${rm(v.amount)} recorded on ${row.number}${v.method ? ` (${v.method})` : ""}`,
      after: { amount: v.amount, paid_date: v.paidDate, method: v.method, note: v.note, stage_id: v.stageId },
    });
    await syncGigPaid(c, docId);
  });
}

/** Summary computed inside a transaction (same connection, sees locks). */
async function getDocumentWith(c: PoolClient, id: number) {
  const d = (await c.query<DocRow>("select * from documents where id = $1", [id])).rows[0];
  const i = await c.query<ItemRow>("select * from document_items where document_id = $1", [id]);
  const s = await c.query<StageRowDb>("select * from payment_stages where document_id = $1", [id]);
  const p = await c.query<PaymentRowDb>("select * from payments where document_id = $1 and deleted_at is null order by paid_date, id", [id]);
  const a = await c.query<AdjRowDb>("select * from document_adjustments where document_id = $1 order by adj_date, id", [id]);
  return summarize(d, i.rows, s.rows, p.rows, a.rows);
}

/** Soft delete: the payment stays in the database (and the audit log) but no longer counts anywhere. */
export async function deletePayment(docId: number, paymentId: number, reason = ""): Promise<void> {
  await tx(async (c) => {
    const r = await c.query<PaymentRowDb & { number: string; status: string }>(
      `select p.*, d.number, d.status from payments p join documents d on d.id = p.document_id
       where p.id = $1 and p.document_id = $2 and p.deleted_at is null for update of p`, [paymentId, docId]);
    const p = r.rows[0];
    if (!p) return;
    if (p.status === "void") throw new DocError("This invoice is void, so its payments can't be changed.");
    const why = reason.trim().slice(0, 300);
    await c.query("update payments set deleted_at = now(), deleted_reason = $2 where id = $1", [paymentId, why]);
    await logAudit(c, {
      action: "payment.deleted", entityType: "payment", entityId: paymentId, docNumber: p.number,
      summary: `Removed payment of ${rm(num(p.amount))} from ${p.number}${why ? `: ${why}` : ""}`,
      before: { amount: num(p.amount), paid_date: p.paid_date, method: p.method, note: p.note }, after: { deleted: true, reason: why },
    });
    await syncGigPaid(c, docId);
  });
}

export async function restorePayment(docId: number, paymentId: number): Promise<void> {
  await tx(async (c) => {
    const r = await c.query<PaymentRowDb & { number: string; status: string }>(
      `select p.*, d.number, d.status from payments p join documents d on d.id = p.document_id
       where p.id = $1 and p.document_id = $2 and p.deleted_at is not null for update of p`, [paymentId, docId]);
    const p = r.rows[0];
    if (!p) throw new DocError("Payment not found.");
    if (p.status === "void") throw new DocError("This invoice is void, so its payments can't be changed.");
    const doc = await getDocumentWith(c, docId);
    if (num(p.amount) > doc.balance + 0.005)
      throw new DocError(`Restoring RM ${num(p.amount).toFixed(2)} would exceed the outstanding balance of RM ${doc.balance.toFixed(2)}.`);
    await c.query("update payments set deleted_at = null, deleted_reason = null where id = $1", [paymentId]);
    await logAudit(c, {
      action: "payment.restored", entityType: "payment", entityId: paymentId, docNumber: p.number,
      summary: `Restored payment of ${rm(num(p.amount))} on ${p.number}`, after: { amount: num(p.amount), paid_date: p.paid_date },
    });
    await syncGigPaid(c, docId);
  });
}

export async function issueStage(docId: number, stageId: number): Promise<void> {
  const doc = await getDocument(docId);
  if (!doc || doc.docType !== "invoice") throw new DocError("Invoice not found.");
  if (doc.storedStatus === "draft") throw new DocError("Mark the invoice as sent before issuing stage invoices.");
  if (doc.storedStatus === "void") throw new DocError("This invoice is void.");
  const st = doc.stages.find((s) => s.id === stageId);
  if (!st) throw new DocError("Stage not found.");
  await query("update payment_stages set issued = true where id = $1 and document_id = $2", [stageId, docId]);
  await logAudit(null, {
    action: "stage.issued", entityType: "stage", entityId: stageId, docNumber: doc.number,
    summary: `Issued stage invoice "${st.label}" (${rm(st.amount)}) on ${doc.number}`,
  });
}

/* ------------------------------------------------------------------ */
/* Revised, add-on and credit                                          */
/* ------------------------------------------------------------------ */

async function liveInvoice(c: PoolClient, id: number, what: string): Promise<DocRow> {
  const d = (await c.query<DocRow>("select * from documents where id = $1 for update", [id])).rows[0];
  if (!d || d.doc_type !== "invoice") throw new DocError("Invoice not found.");
  if (d.status === "void") throw new DocError(`This invoice is void, so you can't ${what}.`);
  if (d.status === "draft") throw new DocError(`This invoice is still a draft. Edit it directly instead.`);
  return d;
}

/** Copy a sent invoice into a new draft (new number, linked by revises_id). The original is voided later, when the revision is sent. */
export async function createRevision(id: number): Promise<number> {
  return tx(async (c) => {
    const o = await liveInvoice(c, id, "revise it");
    const open = await c.query<{ number: string }>("select number from documents where revises_id = $1 and status = 'draft' limit 1", [id]);
    if (open.rows[0]) throw new DocError(`There is already a draft revision (${open.rows[0].number}). Open that one instead.`);
    const number = await nextNumber(c, "invoice");
    const today = todayStr();
    const ins = await c.query<{ id: number }>(
      `insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date,
         discount_type, discount_value, tax_enabled, tax_rate, notes, terms_text, booking_id, revises_id, parent_id, gig_id)
       values ('invoice',$1,'draft',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
      [number, o.client_id, o.category_id, today, addDaysStr(today, 14), o.discount_type, o.discount_value, o.tax_enabled, o.tax_rate, o.notes, o.terms_text, o.booking_id, id, o.parent_id, o.gig_id],
    );
    const newId = ins.rows[0].id;
    await c.query(
      `insert into document_events (document_id, label, event_date, start_time, end_time, venue)
       select $1, label, event_date, start_time, end_time, venue from document_events where document_id = $2`, [newId, id]);
    await c.query(
      `insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id, customised)
       select $1, position, description, qty, rate, inclusions, catalog_item_id, customised from document_items where document_id = $2`, [newId, id]);
    await c.query(
      `insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date)
       select $1, position, label, amount_type, amount_value, due_date from payment_stages where document_id = $2`, [newId, id]);
    await logAudit(c, {
      action: "document.revised", entityType: "document", entityId: newId, docNumber: number,
      summary: `Created revised invoice ${number} from ${o.number}`, before: { document: o.number }, after: { document: number },
    });
    return newId;
  });
}

const addOnSchema = z.object({
  description: z.string().trim().min(1, "Describe the extra charge").max(500),
  qty: z.coerce.number({ error: "Quantity must be a number" }).finite().gt(0, "Quantity must be greater than 0"),
  rate: z.coerce.number({ error: "Rate must be a number" }).finite().min(0, "Rate cannot be negative"),
});

/** New draft invoice for extra charges, linked to the parent via parent_id. */
export async function createAddOn(parentId: number, raw: unknown): Promise<number> {
  const p = addOnSchema.safeParse(raw);
  if (!p.success) throw new DocError(p.error.issues[0].message);
  return createAddOnItems(parentId, [p.data]);
}

/** Add-on draft with several lines (and, optionally, the job expenses those lines bill). The parent invoice stays untouched. */
export async function createAddOnItems(parentId: number, items: { description: string; qty: number; rate: number }[], opts: { billExpenseIds?: number[] } = {}): Promise<number> {
  return tx(async (c) => {
    const o = await liveInvoice(c, parentId, "add extra charges");
    const rootId = o.parent_id ?? o.id; // add-ons of add-ons attach to the main invoice
    const root = rootId === o.id ? o : (await c.query<DocRow>("select * from documents where id = $1", [rootId])).rows[0];
    const number = await nextNumber(c, "invoice");
    const today = todayStr();
    const ins = await c.query<{ id: number }>(
      `insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date,
         discount_type, discount_value, tax_enabled, tax_rate, notes, terms_text, booking_id, parent_id, gig_id)
       values ('invoice',$1,'draft',$2,$3,$4,$5,'percent',0,$6,$7,'',$8,$9,$10,$11) returning id`,
      [number, root.client_id, root.category_id, today, addDaysStr(today, 14), root.tax_enabled, root.tax_rate, root.terms_text, root.booking_id, rootId, root.gig_id],
    );
    const newId = ins.rows[0].id;
    let pos = 0;
    for (const v of items)
      await c.query("insert into document_items (document_id, position, description, qty, rate) values ($1,$2,$3,$4,$5)", [newId, pos++, v.description, v.qty, v.rate]);
    if (opts.billExpenseIds?.length) await billExpenses(c, newId, opts.billExpenseIds);
    const sum = round2(items.reduce((t, v) => t + v.qty * v.rate, 0));
    const what = items.map((v) => v.description).join("; ");
    await logAudit(c, {
      action: "addon.created", entityType: "document", entityId: newId, docNumber: number,
      summary: `Created add-on ${number} to ${root.number}: ${what} (${rm(sum)})`,
      after: items.length === 1 ? { parent: root.number, ...items[0] } : { parent: root.number, items },
    });
    return newId;
  });
}

export type RelatedInvoices = {
  rootId: number;
  members: DocumentListRow[];
  combined: { total: number; paid: number; balance: number };
};

/** The main invoice plus its add-ons. Combined figures count only sent, non-void invoices. */
export async function getRelatedInvoices(docId: number): Promise<RelatedInvoices | null> {
  const r = await queryOne<{ root: number }>("select coalesce(parent_id, id) root from documents where id = $1", [docId]);
  if (!r) return null;
  const ids = (await query<{ id: number }>("select id from documents where id = $1 or parent_id = $1", [r.root])).map((x) => x.id);
  if (ids.length < 2) return null;
  const members = (await listDocuments({ ids })).sort((a, b) => (a.id === r.root ? -1 : b.id === r.root ? 1 : a.id - b.id));
  const live = members.filter((m) => m.storedStatus !== "draft" && m.storedStatus !== "void");
  return {
    rootId: r.root, members,
    combined: {
      total: round2(live.reduce((t, m) => t + m.total, 0)),
      paid: round2(live.reduce((t, m) => t + m.paid, 0)),
      balance: round2(live.reduce((t, m) => t + m.balance, 0)),
    },
  };
}

const adjustmentSchema = z.object({
  amount: z.coerce.number({ error: "Enter an amount" }).finite().gt(0, "Amount must be greater than 0"),
  reason: z.string().trim().min(1, "Please give a reason for the credit").max(500),
  date: dateStr,
});

/** Record a credit / adjustment on an invoice: reduces the balance (never below zero). */
export async function addAdjustment(docId: number, raw: unknown): Promise<void> {
  const p = adjustmentSchema.safeParse(raw);
  if (!p.success) throw new DocError(p.error.issues[0].message);
  const v = p.data;
  await tx(async (c) => {
    const d = await liveInvoice(c, docId, "issue a credit");
    const doc = await getDocumentWith(c, docId);
    if (v.amount > doc.balance + 0.005)
      throw new DocError(`A credit of RM ${v.amount.toFixed(2)} is more than the outstanding balance of RM ${doc.balance.toFixed(2)}.`);
    const ins = await c.query<{ id: number }>(
      "insert into document_adjustments (document_id, adj_date, amount, reason) values ($1,$2,$3,$4) returning id",
      [docId, v.date, v.amount, v.reason]);
    await logAudit(c, {
      action: "adjustment.added", entityType: "adjustment", entityId: ins.rows[0].id, docNumber: d.number,
      summary: `Credit of ${rm(v.amount)} on ${d.number}: ${v.reason}`,
      before: { balance: doc.balance }, after: { balance: round2(doc.balance - v.amount), amount: v.amount, reason: v.reason },
    });
    await syncGigPaid(c, docId);
  });
}

/** Quote -> new draft invoice (copies client, category, events, items, discount, tax, terms). */
export async function convertQuoteToInvoice(quoteId: number): Promise<number> {
  return tx(async (c) => {
    const r = await c.query<DocRow>("select * from documents where id = $1 for update", [quoteId]);
    const q = r.rows[0];
    if (!q || q.doc_type !== "quote") throw new DocError("Quote not found.");
    if (q.status === "converted" || q.converted_to_id) throw new DocError("This quote has already been converted to an invoice.");
    if (q.status === "declined") throw new DocError("A declined quote can't be converted. Reopen it first.");
    if (q.status === "void") throw new DocError("A voided quote can't be converted.");
    // bookings are my own projects: a quote for a freelance client converts without one
    const freelanceClient = q.client_id ? (await c.query("select 1 from clients where id = $1 and kind = 'freelance'", [q.client_id])).rowCount : 0;
    const bookingId = q.booking_id ?? (freelanceClient ? null : await createBookingForDocument(c, q));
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
    // The job's own payment plan wins over the default deposit.
    const plan = bookingId == null ? undefined : (await c.query<{ p: string | null; dep: string | null; bal: string | null }>(
      "select deposit_percent p, deposit_due dep, balance_due bal from bookings where id = $1", [bookingId])).rows[0];
    const stageRows = plan?.p
      ? depositSchedule({ percent: num(plan.p), termsDays: dd?.t ?? 7, issueDate: today, eventDates: evDates }).map((st, i, all) => {
          // keep the plan's exact percentage (depositSchedule rounds to whole numbers)
          const pct = i === 0 ? num(plan.p) : round2(100 - num(plan.p));
          const lastShoot = [...evDates].sort().pop();
          return { ...st, amountValue: String(all.length > 1 ? pct : 100), dueDate: i === 0 ? plan.dep ?? today : plan.bal ?? lastShoot ?? st.dueDate };
        })
      : depositSchedule({ percent: dd?.p ?? 30, termsDays: dd?.t ?? 7, issueDate: today, eventDates: evDates });
    let pos = 0;
    for (const st of stageRows)
      await c.query(
        "insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date) values ($1,$2,$3,$4,$5,$6)",
        [newId, pos++, st.label, st.amountType, st.amountValue, st.dueDate],
      );
    await c.query("update documents set status = 'converted', converted_to_id = $2 where id = $1", [quoteId, newId]);
    await logAudit(c, {
      action: "document.created", entityType: "document", entityId: newId, docNumber: number,
      summary: `Created invoice ${number} from quote ${q.number}`, before: { quote: q.number },
    });
    return newId;
  });
}

/* ------------------------------------------------------------------ */
/* Bookings link                                                       */
/* ------------------------------------------------------------------ */

/** Will "Create invoice" from this quote start with a deposit stage? The job's plan, else the default deposit. */
export async function quoteHasDeposit(bookingId: number | null): Promise<boolean> {
  const r = await queryOne<{ p: number }>(
    `select coalesce((select deposit_percent from bookings where id = $1),
       (select default_deposit_percent from business_profile where id = 1), 30)::float p`, [bookingId]);
  return (r?.p ?? 0) > 0;
}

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
    const fl = d.client_id ? (await c.query("select 1 from clients where id = $1 and kind = 'freelance'", [d.client_id])).rowCount : 0;
    if (fl || d.gig_id) throw new DocError("Bookings are for your own clients. This document is for a freelance client.");
    return createBookingForDocument(c, d);
  });
}

/** Quick-fill chips for the "Add extra charge" form: catalog add-ons for the invoice's category, plus the usual suspects. */
export async function listAddOnChips(categoryId: number | null): Promise<{ label: string; description: string; rate: string }[]> {
  const rows = categoryId
    ? await query<{ name: string; price: string; unit_label: string | null }>(
        "select name, price, unit_label from catalog_items where kind = 'addon' and active and category_id = $1 order by sort, id limit 12", [categoryId])
    : [];
  const chips = rows.map((r) => ({ label: r.name, description: r.name, rate: num(r.price) ? String(num(r.price)) : "" }));
  // starter chips, unless the catalog already has a similar one (e.g. "Travel (outstation)")
  for (const [name, key] of [["Overtime (per hour)", "overtime"], ["Travel", "travel"], ["Extra edits", "extra edit"]])
    if (!chips.some((c) => c.label.toLowerCase().includes(key))) chips.push({ label: name, description: name, rate: "" });
  return chips;
}
