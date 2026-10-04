"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { assistantConfigured, createLlm } from "@/lib/assistant/llm";
import { runAssistant, type AskResult, type HistoryTurn } from "@/lib/assistant/run";
import { cancelProposal, confirmProposal, type ConfirmResult } from "@/lib/assistant/proposals";

export async function askAction(history: HistoryTurn[], message: string): Promise<AskResult> {
  const s = await requireSession();
  if (!assistantConfigured()) return { type: "error", error: "Ask Darkroom isn't set up yet." };
  const h = Array.isArray(history) ? history.slice(-10).map((t) => ({ role: t.role === "assistant" ? "assistant" as const : "user" as const, text: String(t.text ?? "").slice(0, 2000) })) : [];
  return runAssistant({ userId: s.userId, history: h, message: String(message ?? ""), llm: createLlm() });
}

function refresh() {
  for (const p of ["/", "/invoices", "/quotes", "/clients", "/bookings"]) revalidatePath(p);
}

/** Executes the stored proposal (saved as a draft for documents). The posted card is never trusted. */
export async function confirmAction(proposalId: string): Promise<ConfirmResult> {
  const s = await requireSession();
  const r = await confirmProposal(s.userId, String(proposalId));
  if (r.ok) refresh();
  return r;
}

/** Same as confirm, but the client then opens the edit page (editHref in the result). */
export async function draftEditAction(proposalId: string): Promise<ConfirmResult> {
  return confirmAction(proposalId);
}

export async function cancelAction(proposalId: string): Promise<{ ok: boolean }> {
  const s = await requireSession();
  return { ok: await cancelProposal(s.userId, String(proposalId)) };
}
