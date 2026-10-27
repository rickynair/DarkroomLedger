import { lastBackupAt } from "@/lib/backup";
import { todayKL } from "@/lib/dates";
import { RestoreBackup } from "./RestoreBackup";
import { AutoBackups } from "./AutoBackups";

const STALE_DAYS = 30;

/** "Last backup" line (amber when there is none or it is old) plus the restore tool, for Settings > Documents & data. */
export async function BackupExtras() {
  const last = await lastBackupAt();
  const lastKL = last?.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }) ?? null;
  const age = lastKL ? Math.floor((Date.parse(`${todayKL()}T00:00:00Z`) - Date.parse(`${lastKL}T00:00:00Z`)) / 86_400_000) : null;
  const stale = age == null || age > STALE_DAYS;
  return (
    <>
      <p className={`text-sm ${stale ? "text-amber" : "text-muted"}`} data-testid="backup-last" data-stale={stale ? "1" : "0"}>
        {last
          ? `Last backup: ${last.toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric" })}${age != null && age > 0 ? ` (${age} days ago)` : ""}.`
          : "You have not downloaded a backup yet."}
        {stale && " A fresh backup once a month keeps your records safe."}
      </p>
      <AutoBackups />
      <RestoreBackup />
    </>
  );
}
