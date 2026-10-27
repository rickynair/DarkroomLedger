"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { runBackup } from "@/lib/autobackup";

export async function backupNowAction() {
  await requireSession();
  await runBackup();
  revalidatePath("/settings");
}
