"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  DocError, addAdjustment, createAddOn, createRevision, deleteDocument, deletePayment, issueStage, markSent,
  getDocument, recordPayment, restorePayment, saveDocument, todayStr, voidDocument, type DocType,
} from "@/lib/documents";

export type ActionState = { error?: string; ok?: string } | null;

const fail = (e: unknown): ActionState => {
  if (e instanceof DocError) return { error: e.message };
  throw e;
};
const base = (t: DocType) => (t === "invoice" ? "/invoices" : "/quotes");

export async function saveDocumentAction(type: DocType, id: number | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  let payload: unknown;
  try { payload = JSON.parse(String(fd.get("payload") ?? "")); } catch { return { error: "Could not read the form. Please try again." }; }
  let saved: { id: number };
  try { saved = await saveDocument(type, id, payload); } catch (e) { return fail(e); }
  revalidatePath(base(type));
  redirect(`${base(type)}/${saved.id}`);
}

export async function markSentAction(id: number): Promise<ActionState> {
  await requireSession();
  try { await markSent(id); } catch (e) { return fail(e); }
  revalidatePath("/invoices"); revalidatePath("/quotes");
  return { ok: "Marked as sent." };
}

export async function deleteDocumentAction(id: number): Promise<ActionState> {
  await requireSession();
  let t: DocType;
  try { t = await deleteDocument(id); } catch (e) { return fail(e); }
  revalidatePath(base(t));
  redirect(base(t));
}

export async function recordPaymentAction(docId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  const stage = String(fd.get("stageId") ?? "");
  try {
    await recordPayment(docId, {
      paidDate: String(fd.get("paidDate") ?? ""),
      amount: String(fd.get("amount") ?? ""),
      method: String(fd.get("method") ?? ""),
      note: String(fd.get("note") ?? ""),
      stageId: stage ? Number(stage) : null,
    });
  } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`); revalidatePath("/invoices");
  return { ok: "Payment recorded." };
}

/** One tap from the list: record the whole outstanding balance as received today. */
export async function payInFullAction(docId: number): Promise<ActionState> {
  await requireSession();
  try {
    const d = await getDocument(docId);
    if (!d || d.docType !== "invoice") return { error: "Invoice not found." };
    if (d.balance <= 0) return { ok: "Already paid." };
    await recordPayment(docId, { paidDate: todayStr(), amount: String(d.balance), method: "", note: "Marked paid from the list", stageId: null });
  } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`); revalidatePath("/invoices"); revalidatePath("/"); revalidatePath("/earnings");
  return { ok: "Marked as paid." };
}

export async function deletePaymentAction(docId: number, paymentId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  try { await deletePayment(docId, paymentId, String(fd.get("reason") ?? "")); } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`); revalidatePath("/invoices");
  return { ok: "Payment removed." };
}

export async function restorePaymentAction(docId: number, paymentId: number): Promise<ActionState> {
  await requireSession();
  try { await restorePayment(docId, paymentId); } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`); revalidatePath("/invoices");
  return { ok: "Payment restored." };
}

export async function voidDocumentAction(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  try { await voidDocument(id, fd.get("reason")); } catch (e) { return fail(e); }
  revalidatePath("/invoices"); revalidatePath("/quotes"); revalidatePath(`/invoices/${id}`); revalidatePath(`/quotes/${id}`);
  return { ok: "Document voided." };
}

/** Send a revised invoice: also voids the original and (optionally) moves its payments over. */
export async function sendRevisionAction(id: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  try { await markSent(id, { transferPayments: fd.get("transfer") === "on" }); } catch (e) { return fail(e); }
  revalidatePath("/invoices"); revalidatePath(`/invoices/${id}`);
  return { ok: "Marked as sent. The original invoice has been voided." };
}

export async function createRevisionAction(id: number): Promise<ActionState> {
  await requireSession();
  let newId: number;
  try { newId = await createRevision(id); } catch (e) { return fail(e); }
  revalidatePath("/invoices");
  redirect(`/invoices/${newId}`);
}

export async function createAddOnAction(parentId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  let newId: number;
  try {
    newId = await createAddOn(parentId, {
      description: String(fd.get("description") ?? ""), qty: String(fd.get("qty") ?? ""), rate: String(fd.get("rate") ?? ""),
    });
  } catch (e) { return fail(e); }
  revalidatePath("/invoices"); revalidatePath(`/invoices/${parentId}`);
  redirect(`/invoices/${newId}`);
}

export async function addAdjustmentAction(docId: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireSession();
  try {
    await addAdjustment(docId, { amount: String(fd.get("amount") ?? ""), reason: String(fd.get("reason") ?? ""), date: String(fd.get("date") ?? "") });
  } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`); revalidatePath("/invoices");
  return { ok: "Credit recorded." };
}

export async function issueStageAction(docId: number, stageId: number): Promise<ActionState> {
  await requireSession();
  try { await issueStage(docId, stageId); } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`);
  redirect(`/invoices/${docId}/stage/${stageId}`);
}
