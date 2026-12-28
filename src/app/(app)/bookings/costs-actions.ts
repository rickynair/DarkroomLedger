"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError } from "@/lib/documents";
import { deleteCost, saveCost, saveVendor, setCostPaid } from "@/lib/costs";

/** `values` echoes the submitted fields on an error: React resets uncontrolled forms after an action, so the form re-fills from it. */
export type CostState = { ok?: boolean; error?: string; stamp?: number; values?: Record<string, string> } | null;
const echo = (fd: FormData) => Object.fromEntries([...fd].filter(([, v]) => typeof v === "string")) as Record<string, string>;

function refresh(bookingId?: number) {
  if (bookingId) revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/own");
  revalidatePath("/earnings", "layout");
  revalidatePath("/");
}
const posInt = (v: FormDataEntryValue | null) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

/** Add (no cost_id) or edit a cost. `stamp` changes only on success so the add form can reset itself. */
export async function saveCostAction(bookingId: number, prev: CostState, fd: FormData): Promise<CostState> {
  await requireSession();
  try {
    await saveCost(bookingId, posInt(fd.get("cost_id")), {
      payee: String(fd.get("payee") ?? ""), kind: String(fd.get("kind") ?? ""), role: String(fd.get("role") ?? ""),
      description: String(fd.get("description") ?? ""), amount: String(fd.get("amount") ?? ""),
      dueDate: String(fd.get("due_date") ?? ""), paid: fd.get("paid") === "on", paidDate: String(fd.get("paid_date") ?? ""),
    });
  } catch (e) {
    if (e instanceof DocError) return { error: e.message, stamp: prev?.stamp, values: echo(fd) };
    throw e;
  }
  refresh(bookingId);
  return { ok: true, stamp: Date.now() };
}

export async function setCostPaidAction(id: number, paid: boolean): Promise<void> {
  await requireSession();
  const r = await setCostPaid(id, paid);
  refresh(r?.bookingId);
}

export async function deleteCostAction(id: number): Promise<void> {
  await requireSession();
  const r = await deleteCost(id);
  refresh(r?.bookingId);
}

export async function saveVendorAction(prev: CostState, fd: FormData): Promise<CostState> {
  await requireSession();
  try {
    await saveVendor(posInt(fd.get("id")), {
      name: String(fd.get("name") ?? ""), defaultRole: String(fd.get("default_role") ?? ""), phone: String(fd.get("phone") ?? ""),
      email: String(fd.get("email") ?? ""), notes: String(fd.get("notes") ?? ""), active: fd.get("active") === "on",
    });
  } catch (e) {
    if (e instanceof DocError) return { error: e.message, stamp: prev?.stamp, values: echo(fd) };
    throw e;
  }
  revalidatePath("/bookings/vendors");
  revalidatePath("/bookings", "layout");
  revalidatePath("/own");
  return { ok: true, stamp: Date.now() };
}
