"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError, convertQuoteToInvoice, setQuoteStatus, type QuoteStatus } from "@/lib/documents";
import type { ActionState } from "../invoices/actions";

export async function convertQuoteAction(id: number): Promise<ActionState> {
  await requireSession();
  let newId: number;
  try { newId = await convertQuoteToInvoice(id); } catch (e) {
    if (e instanceof DocError) return { error: e.message };
    throw e;
  }
  revalidatePath("/quotes"); revalidatePath("/invoices");
  redirect(`/invoices/${newId}/edit`);
}

export async function setQuoteStatusAction(id: number, status: QuoteStatus): Promise<ActionState> {
  await requireSession();
  try { await setQuoteStatus(id, status); } catch (e) {
    if (e instanceof DocError) return { error: e.message };
    throw e;
  }
  revalidatePath("/quotes"); revalidatePath(`/quotes/${id}`);
  return { ok: "Status updated." };
}
