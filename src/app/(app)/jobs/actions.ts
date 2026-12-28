"use server";
import { requireSession } from "@/lib/auth";
import { jobsOnDate, type JobKind } from "@/lib/jobs";

export type Clash = { kind: JobKind; id: number; title: string; time: string };

/** Jobs already on a date (either kind), so the Add job form can warn about a clash before saving. */
export async function clashesOnDate(date: string, skip?: { kind: JobKind; id: number }): Promise<Clash[]> {
  await requireSession();
  return jobsOnDate(String(date), skip);
}

/** Save a client's mobile number from the place that needs it (Send / Chase), instead of sending the owner to the client page. */
export async function saveClientPhoneAction(clientId: number, phone: string): Promise<{ ok?: true; error?: string }> {
  await requireSession();
  const { normalisePhone } = await import("@/lib/whatsapp");
  const raw = String(phone ?? "").trim();
  if (!Number.isInteger(clientId)) return { error: "Choose a client first." };
  if (!normalisePhone(raw)) return { error: "That doesn't look like a Malaysian mobile number (e.g. 012-345 6789)." };
  const { query } = await import("@/lib/db");
  const { revalidatePath } = await import("next/cache");
  await query("update clients set phone = $2 where id = $1", [clientId, raw]);
  revalidatePath("/own"); revalidatePath("/freelance"); revalidatePath("/clients"); revalidatePath("/");
  return { ok: true };
}
