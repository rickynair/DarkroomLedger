"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  DocError, deleteDocument, deletePayment, issueStage, markSent, recordPayment, saveDocument, type DocType,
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

export async function deletePaymentAction(docId: number, paymentId: number): Promise<ActionState> {
  await requireSession();
  await deletePayment(docId, paymentId);
  revalidatePath(`/invoices/${docId}`);
  return { ok: "Payment removed." };
}

export async function issueStageAction(docId: number, stageId: number): Promise<ActionState> {
  await requireSession();
  try { await issueStage(docId, stageId); } catch (e) { return fail(e); }
  revalidatePath(`/invoices/${docId}`);
  redirect(`/invoices/${docId}/stage/${stageId}`);
}
