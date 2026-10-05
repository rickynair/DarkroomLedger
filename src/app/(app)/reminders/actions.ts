"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";

/** Remember that the owner just tapped a WhatsApp reminder, so rows can say "Reminded 2 days ago". Fired from the click, never blocks it. */
export async function markRemindedAction(documentId: number, stageId: number | null): Promise<void> {
  await requireSession();
  if (!Number.isInteger(documentId)) return;
  await query("update documents set last_reminded_at = now(), reminder_count = reminder_count + 1 where id = $1", [documentId]);
  if (stageId != null && Number.isInteger(stageId))
    await query(
      "update payment_stages set last_reminded_at = now(), reminder_count = reminder_count + 1 where id = $1 and document_id = $2",
      [stageId, documentId],
    );
  revalidatePath("/reminders");
  revalidatePath("/");
  revalidatePath(`/invoices/${documentId}`);
  revalidatePath(`/quotes/${documentId}`);
}
