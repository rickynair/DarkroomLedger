import { autoBackupConfigured, listBackups, KEEP } from "@/lib/autobackup";
import { backupNowAction } from "./autobackupActions";

const fmt = (d: Date) => d.toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Weekly automatic backups: when they ran, a download link for each, and a button to take one now. */
export async function AutoBackups() {
  if (!autoBackupConfigured()) return null;
  const rows = await listBackups().catch(() => null);
  return (
    <div className="grid gap-2" data-testid="autobackup-card">
      <h3 className="font-semibold">Automatic backups</h3>
      <p className="text-sm text-muted">A backup is saved every week and the latest {KEEP} are kept, so you can go back weeks if something is changed or deleted by mistake.</p>
      {rows === null ? <p className="text-sm text-badtext">Could not read the backup list right now.</p>
        : rows.length === 0 ? <p className="text-sm text-muted" data-testid="autobackup-empty">No automatic backup yet. The first one is saved on Monday morning, or press the button below.</p> : (
          <ul className="grid gap-1 list-none p-0 m-0" data-testid="autobackup-list">
            {rows.map((b) => (
              <li key={b.name} className="flex items-center justify-between gap-3 min-h-11 text-sm">
                <span className="min-w-0 truncate">{fmt(b.at)} · {kb(b.size)}</span>
                <a href={`/settings/backup/auto/${b.name}`} className="text-amber underline min-h-11 inline-flex items-center shrink-0" data-testid="autobackup-link">Download</a>
              </li>
            ))}
          </ul>
        )}
      <form action={backupNowAction}>
        <button className="btn btn-ghost w-full sm:w-auto" data-testid="autobackup-now">Back up now</button>
      </form>
    </div>
  );
}
