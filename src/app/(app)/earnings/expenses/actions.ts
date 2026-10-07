"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError } from "@/lib/documents";
import { deleteExpense, saveExpense } from "@/lib/expenses";

export type ExpenseState = { ok?: boolean; error?: string; stamp?: number } | null;

/** Add (no id) or edit (id) an expense. `stamp` changes only on success so the add form can reset itself. */
export async function saveExpenseAction(prev: ExpenseState, fd: FormData): Promise<ExpenseState> {
  await requireSession();
  const id = Number(fd.get("id"));
  try {
    await saveExpense(Number.isInteger(id) && id > 0 ? id : null, {
      spentDate: String(fd.get("spent_date") ?? ""), amount: String(fd.get("amount") ?? ""),
      category: String(fd.get("category") ?? ""), vendor: String(fd.get("vendor") ?? ""), note: String(fd.get("note") ?? ""),
      bookingId: String(fd.get("booking_id") ?? ""), receiptNote: String(fd.get("receipt_note") ?? ""),
      gigId: String(fd.get("gig_id") ?? ""), reimbursable: fd.get("reimbursable") === "on",
    });
  } catch (e) {
    if (e instanceof DocError) return { error: e.message, stamp: prev?.stamp };
    throw e;
  }
  revalidatePath("/earnings", "layout"); revalidatePath("/gigs", "layout");
  return { ok: true, stamp: Date.now() };
}

export async function deleteExpenseAction(id: number): Promise<ExpenseState> {
  await requireSession();
  try { await deleteExpense(id); } catch (e) {
    if (e instanceof DocError) return { error: e.message };
    throw e;
  }
  revalidatePath("/earnings", "layout"); revalidatePath("/gigs", "layout");
  return { ok: true };
}
