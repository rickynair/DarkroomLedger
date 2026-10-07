import { z } from "zod";
import { query, queryOne } from "./db";
import { DocError, friendlyIssue } from "./documents";
import { round2 } from "./money";
import { addMonths } from "./earnings";

import { EXPENSE_CATEGORIES, type ExpenseCategory } from "./expense-categories";
export { EXPENSE_CATEGORIES, type ExpenseCategory };

export type Expense = {
  id: number; spentDate: string; amount: number; category: ExpenseCategory; vendor: string; note: string;
  bookingId: number | null; bookingTitle: string | null; receiptNote: string;
  gigId: number | null; gigName: string | null; reimbursable: boolean;
  billedDocumentId: number | null; billedNumber: string | null;
};

type Row = {
  id: number; spent_date: string; amount: string; category: ExpenseCategory; vendor: string; note: string;
  booking_id: number | null; booking_title: string | null; receipt_note: string;
  gig_id: number | null; gig_name: string | null; reimbursable: boolean; billed_document_id: number | null; billed_number: string | null;
};
const map = (r: Row): Expense => ({
  id: r.id, spentDate: r.spent_date, amount: Number(r.amount), category: r.category, vendor: r.vendor, note: r.note,
  bookingId: r.booking_id, bookingTitle: r.booking_title, receiptNote: r.receipt_note,
  gigId: r.gig_id, gigName: r.gig_name, reimbursable: r.reimbursable, billedDocumentId: r.billed_document_id, billedNumber: r.billed_number,
});

const SELECT = `select e.id, e.spent_date, e.amount, e.category, e.vendor, e.note, e.booking_id, e.receipt_note, b.title booking_title,
    e.gig_id, g.name gig_name, e.reimbursable, e.billed_document_id, bd.number billed_number
  from expenses e left join bookings b on b.id = e.booking_id left join freelance_gigs g on g.id = e.gig_id
  left join documents bd on bd.id = e.billed_document_id`;

/** All expenses of one freelance job, oldest first. */
export async function listGigExpenses(gigId: number): Promise<Expense[]> {
  const rows = await query<Row>(`${SELECT} where e.gig_id = $1 order by e.spent_date, e.id`, [gigId]);
  return rows.map(map);
}

export async function listExpenses(ym: string): Promise<Expense[]> {
  const rows = await query<Row>(`${SELECT} where e.spent_date >= $1 and e.spent_date < $2 order by e.spent_date desc, e.id desc`, [`${ym}-01`, `${addMonths(ym, 1)}-01`]);
  return rows.map(map);
}

export async function getExpense(id: number): Promise<Expense | null> {
  if (!Number.isInteger(id)) return null;
  const r = await queryOne<Row>(`${SELECT} where e.id = $1`, [id]);
  return r ? map(r) : null;
}

export const expenseSchema = z.object({
  spentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date you paid"),
  amount: z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "Amount must be like 45 or 45.50").refine((v) => Number(v) > 0, "Amount must be more than 0"),
  category: z.enum(EXPENSE_CATEGORIES, { error: "Choose a category" }),
  vendor: z.string().trim().max(200, "Paid to is too long").default(""),
  note: z.string().trim().max(500, "Note is too long").default(""),
  bookingId: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)).default(null),
  receiptNote: z.string().trim().max(300, "Receipt note is too long").default(""),
  gigId: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)).default(null),
  reimbursable: z.boolean().default(false),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export async function saveExpense(id: number | null, raw: unknown): Promise<{ id: number }> {
  const r = expenseSchema.safeParse(raw);
  if (!r.success) throw new DocError(r.error.issues[0].message || friendlyIssue(r.error.issues[0]));
  const d = r.data;
  if (d.bookingId != null && d.gigId != null) throw new DocError("An expense belongs to a booking or to a freelance job, not both.");
  if (d.bookingId != null && !(await queryOne("select 1 from bookings where id = $1", [d.bookingId]))) throw new DocError("That booking no longer exists.");
  if (d.gigId != null && !(await queryOne("select 1 from freelance_gigs where id = $1", [d.gigId]))) throw new DocError("That freelance job no longer exists.");
  if (d.reimbursable && d.gigId == null) throw new DocError("Only expenses on a freelance job can be reimbursed by the client.");
  const p = [d.spentDate, round2(Number(d.amount)), d.category, d.vendor, d.note, d.bookingId, d.receiptNote, d.gigId, d.reimbursable];
  if (id == null) {
    const row = await queryOne<{ id: number }>(
      "insert into expenses (spent_date, amount, category, vendor, note, booking_id, receipt_note, gig_id, reimbursable) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", p);
    return { id: row!.id };
  }
  const cur = await queryOne<{ billed: string | null; reimbursable: boolean; gig_id: number | null }>(
    "select bd.number billed, e.reimbursable, e.gig_id from expenses e left join documents bd on bd.id = e.billed_document_id where e.id = $1", [id]);
  if (cur?.billed && (cur.reimbursable !== d.reimbursable || cur.gig_id !== d.gigId))
    throw new DocError(`This expense is already billed on ${cur.billed}. Change or void the invoice first.`);
  const row = await queryOne<{ id: number }>(
    "update expenses set spent_date=$2, amount=$3, category=$4, vendor=$5, note=$6, booking_id=$7, receipt_note=$8, gig_id=$9, reimbursable=$10 where id=$1 returning id", [id, ...p]);
  if (!row) throw new DocError("That expense no longer exists.");
  return { id: row.id };
}

export async function deleteExpense(id: number): Promise<void> {
  const b = await queryOne<{ number: string }>("select d.number from expenses e join documents d on d.id = e.billed_document_id where e.id = $1", [id]);
  if (b) throw new DocError(`This expense is billed on ${b.number}, so it can't be deleted. Change or void the invoice first.`);
  await query("delete from expenses where id = $1", [id]);
}
