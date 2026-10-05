import { requireSession } from "@/lib/auth";
import { todayKL } from "@/lib/dates";
import { buildBackup, markBackupDone } from "@/lib/backup";

export const dynamic = "force-dynamic";

// Everything the owner entered, as one JSON file (every business table, in foreign-key order).
// Logins and password hashes are never included. Downloading also stamps "Last backup" in Settings.
export async function GET() {
  await requireSession();
  const body = JSON.stringify(await buildBackup(), null, 2);
  await markBackupDone();
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="darkroom-ledger-backup-${todayKL()}.json"`,
      "cache-control": "no-store",
    },
  });
}
