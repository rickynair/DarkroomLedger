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
};

type Row = {
  id: number; spent_date: string; amount: string; category: ExpenseCategory; vendor: string; note: string;
  booking_id: number | null; booking_title: string | null; receipt_note: string;
};
const map = (r: Row): Expense => ({
  id: r.id, spentDate: r.spent_date, amount: Number(r.amount), category: r.category, vendor: r.vendor, note: r.note,
  bookingId: r.booking_id, bookingTitle: r.booking_title, receiptNote: r.receipt_note,
});

const SELECT = `select e.id, e.spent_date, e.amount, e.category, e.vendor, e.note, e.booking_id, e.receipt_note, b.title booking_title
  from expenses e left join bookings b on b.id = e.booking_id`;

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
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export async function saveExpense(id: number | null, raw: unknown): Promise<{ id: number }> {
  const r = expenseSchema.safeParse(raw);
  if (!r.success) throw new DocError(r.error.issues[0].message || friendlyIssue(r.error.issues[0]));
  const d = r.data;
  if (d.bookingId != null && !(await queryOne("select 1 from bookings where id = $1", [d.bookingId]))) throw new DocError("That booking no longer exists.");
  const p = [d.spentDate, round2(Number(d.amount)), d.category, d.vendor, d.note, d.bookingId, d.receiptNote];
  if (id == null) {
    const row = await queryOne<{ id: number }>(
      "insert into expenses (spent_date, amount, category, vendor, note, booking_id, receipt_note) values ($1,$2,$3,$4,$5,$6,$7) returning id", p);
    return { id: row!.id };
  }
  const row = await queryOne<{ id: number }>(
    "update expenses set spent_date=$2, amount=$3, category=$4, vendor=$5, note=$6, booking_id=$7, receipt_note=$8 where id=$1 returning id", [id, ...p]);
  if (!row) throw new DocError("That expense no longer exists.");
  return { id: row.id };
}

export async function deleteExpense(id: number): Promise<void> {
  await query("delete from expenses where id = $1", [id]);
}
