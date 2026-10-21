"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";

/** Saves the optional yearly target. Blank or 0 clears it. */
export async function saveYearlyTarget(_prev: { ok?: boolean; error?: string } | null, fd: FormData): Promise<{ ok?: boolean; error?: string }> {
  await requireSession();
  const raw = String(fd.get("target") ?? "").replace(/[,\sRM]/gi, "");
  if (raw === "" || Number(raw) === 0) {
    await query("update business_profile set yearly_target = null where id = 1");
  } else {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 99999999) return { error: "Enter an amount like 60000." };
    await query("update business_profile set yearly_target = $1 where id = 1", [Math.round(n * 100) / 100]);
  }
  revalidatePath("/");
  return { ok: true };
}
