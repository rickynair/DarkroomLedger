"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";

export type DepositState = { ok?: boolean; error?: string } | null;

/** Deposit-first defaults used to pre-fill new invoices. */
export async function saveDepositDefaults(_: DepositState, fd: FormData): Promise<DepositState> {
  await requireSession();
  const pct = String(fd.get("deposit_percent") ?? "").trim();
  const days = String(fd.get("terms_days") ?? "").trim();
  if (!/^\d{1,3}$/.test(pct) || Number(pct) > 100) return { error: "Deposit must be a whole number from 0 to 100 (0 turns it off)." };
  if (!/^\d{1,3}$/.test(days)) return { error: "Payment terms must be a whole number of days (0 to 365)." };
  if (Number(days) > 365) return { error: "Payment terms must be a whole number of days (0 to 365)." };
  await query("update business_profile set default_deposit_percent = $1, default_payment_terms_days = $2 where id = 1", [Number(pct), Number(days)]);
  revalidatePath("/settings"); revalidatePath("/invoices/new");
  return { ok: true };
}
