"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  BackupError, currentSummary, parseBackup, restoreBackup, summarizeBackup, type Summary,
} from "@/lib/backup";

export type RestorePreview =
  | { ok: true; fileName: string; exportedAt: string | null; backup: Summary; current: Summary; warnings: string[] }
  | { ok: false; error: string };
export type RestoreResult = { ok: true; summary: Summary } | { ok: false; error: string };

const MAX_BYTES = 4 * 1024 * 1024;

async function readFile(fd: FormData) {
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) throw new BackupError("Choose a backup file first.");
  if (f.size > MAX_BYTES) throw new BackupError("That file is too large to be a Darkroom Ledger backup.");
  return { name: f.name, parsed: parseBackup(await f.text()) };
}

/** Step 1: read the file and say what it holds. Changes nothing. */
export async function previewRestore(fd: FormData): Promise<RestorePreview> {
  await requireSession();
  try {
    const { name, parsed } = await readFile(fd);
    return { ok: true, fileName: name, exportedAt: parsed.exportedAt, backup: summarizeBackup(parsed), current: await currentSummary(), warnings: parsed.warnings };
  } catch (e) {
    if (e instanceof BackupError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Step 2: replace everything with the file. Needs the owner to have typed RESTORE. */
export async function runRestore(fd: FormData): Promise<RestoreResult> {
  await requireSession();
  if (String(fd.get("confirm") ?? "") !== "RESTORE") return { ok: false, error: "Type RESTORE (in capitals) to confirm." };
  try {
    const { parsed } = await readFile(fd);
    await restoreBackup(parsed);
    revalidatePath("/", "layout");
    return { ok: true, summary: await currentSummary() };
  } catch (e) {
    if (e instanceof BackupError) return { ok: false, error: e.message };
    throw e;
  }
}
