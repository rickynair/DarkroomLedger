import { z } from "zod";
import { query, queryOne } from "./db";
import { DocError, friendlyIssue } from "./documents";
import { round2 } from "./money";
import { todayKL } from "./dates";

import { COST_KINDS, type CostKind } from "./cost-kinds";
export { COST_KINDS, type CostKind };

export type Cost = {
  id: number; bookingId: number; vendorId: number | null; kind: CostKind; payee: string; role: string; description: string;
  amount: number; dueDate: string | null; paid: boolean; paidDate: string | null;
};
type Row = {
  id: number; booking_id: number; vendor_id: number | null; kind: CostKind; payee: string; role: string; description: string;
  amount: string; due_date: string | null; paid: boolean; paid_date: string | null;
};
const map = (r: Row): Cost => ({
  id: r.id, bookingId: r.booking_id, vendorId: r.vendor_id, kind: r.kind, payee: r.payee, role: r.role, description: r.description,
  amount: Number(r.amount), dueDate: r.due_date, paid: r.paid, paidDate: r.paid_date,
});
// dates come back as 'YYYY-MM-DD' strings (see db.ts type parsers); to_char keeps this file independent of that.
const COLS = `id, booking_id, vendor_id, kind, payee, role, description, amount::text amount,
  to_char(due_date,'YYYY-MM-DD') due_date, paid, to_char(paid_date,'YYYY-MM-DD') paid_date`;

export async function listCosts(bookingId: number): Promise<Cost[]> {
  const rows = await query<Row>(`select ${COLS} from booking_costs where booking_id = $1 order by paid, coalesce(due_date, '9999-12-31'), id`, [bookingId]);
  return rows.map(map);
}

/** Unpaid costs per booking, for the "to pay" chip on the Bookings list. */
export async function unpaidCostsByBooking(ids: number[]): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  const rows = await query<{ booking_id: number; s: string }>(
    "select booking_id, sum(amount)::text s from booking_costs where not paid and booking_id = any($1::int[]) group by booking_id", [ids]);
  return new Map(rows.map((r) => [r.booking_id, Number(r.s)]));
}

const date = (msg: string) => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, msg);
export const costSchema = z.object({
  payee: z.string().trim().min(1, "Who are you paying?").max(200, "Payee is too long"),
  kind: z.enum(COST_KINDS, { error: "Choose a type" }),
  role: z.string().trim().max(200, "Role is too long").default(""),
  description: z.string().trim().max(500, "Description is too long").default(""),
  amount: z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "Amount must be like 45 or 45.50").refine((v) => Number(v) > 0, "Amount must be more than 0"),
  dueDate: z.union([z.literal(""), date("Choose a valid due date")]).default(""),
  paid: z.boolean().default(false),
  paidDate: z.union([z.literal(""), date("Choose a valid paid date")]).default(""),
});

export async function saveCost(bookingId: number, id: number | null, raw: unknown): Promise<{ id: number }> {
  const r = costSchema.safeParse(raw);
  if (!r.success) throw new DocError(r.error.issues[0].message || friendlyIssue(r.error.issues[0]));
  const d = r.data;
  if (!(await queryOne("select 1 from bookings where id = $1", [bookingId]))) throw new DocError("That booking no longer exists.");
  const vendor = await queryOne<{ id: number; default_role: string }>("select id, default_role from vendors where lower(name) = lower($1) order by active desc, id limit 1", [d.payee]);
  const role = d.role || vendor?.default_role || "";
  const paidDate = d.paid ? d.paidDate || todayKL() : null;
  const p = [d.payee, d.kind, role, d.description, round2(Number(d.amount)), d.dueDate || null, d.paid, paidDate, vendor?.id ?? null];
  if (id == null) {
    const row = await queryOne<{ id: number }>(
      `insert into booking_costs (booking_id, payee, kind, role, description, amount, due_date, paid, paid_date, vendor_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [bookingId, ...p]);
    return { id: row!.id };
  }
  const row = await queryOne<{ id: number }>(
    `update booking_costs set payee=$3, kind=$4, role=$5, description=$6, amount=$7, due_date=$8, paid=$9, paid_date=$10, vendor_id=$11
     where id=$1 and booking_id=$2 returning id`, [id, bookingId, ...p]);
  if (!row) throw new DocError("That cost no longer exists.");
  return { id: row.id };
}

export async function setCostPaid(id: number, paid: boolean): Promise<{ bookingId: number } | null> {
  const row = await queryOne<{ booking_id: number }>(
    "update booking_costs set paid = $2, paid_date = case when $2 then $3::date else null end where id = $1 returning booking_id",
    [id, paid, todayKL()]);
  return row ? { bookingId: row.booking_id } : null;
}

export async function deleteCost(id: number): Promise<{ bookingId: number } | null> {
  const row = await queryOne<{ booking_id: number }>("delete from booking_costs where id = $1 returning booking_id", [id]);
  return row ? { bookingId: row.booking_id } : null;
}

/* ------------------------------ vendors ------------------------------ */

export type Vendor = { id: number; name: string; defaultRole: string; phone: string; email: string; notes: string; active: boolean };
type VRow = { id: number; name: string; default_role: string; phone: string; email: string; notes: string; active: boolean };
const vmap = (r: VRow): Vendor => ({ id: r.id, name: r.name, defaultRole: r.default_role, phone: r.phone, email: r.email, notes: r.notes, active: r.active });

export async function listVendors(opts: { activeOnly?: boolean } = {}): Promise<Vendor[]> {
  const rows = await query<VRow>(`select id, name, default_role, phone, email, notes, active from vendors ${opts.activeOnly ? "where active" : ""} order by (not active), lower(name), id`);
  return rows.map(vmap);
}

export const vendorSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(200, "Name is too long"),
  defaultRole: z.string().trim().max(200, "Role is too long").default(""),
  phone: z.string().trim().max(60, "Phone is too long").default(""),
  email: z.string().trim().max(200, "Email is too long").refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "That email does not look right").default(""),
  notes: z.string().trim().max(1000, "Notes are too long").default(""),
  active: z.boolean().default(true),
});

export async function saveVendor(id: number | null, raw: unknown): Promise<{ id: number }> {
  const r = vendorSchema.safeParse(raw);
  if (!r.success) throw new DocError(r.error.issues[0].message || friendlyIssue(r.error.issues[0]));
  const d = r.data;
  const p = [d.name, d.defaultRole, d.phone, d.email, d.notes, d.active];
  if (id == null) {
    const row = await queryOne<{ id: number }>("insert into vendors (name, default_role, phone, email, notes, active) values ($1,$2,$3,$4,$5,$6) returning id", p);
    return { id: row!.id };
  }
  const row = await queryOne<{ id: number }>("update vendors set name=$2, default_role=$3, phone=$4, email=$5, notes=$6, active=$7 where id=$1 returning id", [id, ...p]);
  if (!row) throw new DocError("That person no longer exists.");
  return { id: row.id };
}
