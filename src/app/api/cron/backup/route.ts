import { timingSafeEqual } from "node:crypto";
import { autoBackupConfigured, runBackup } from "@/lib/autobackup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Called weekly by Vercel Cron (vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
// No session exists for a cron call, so src/proxy.ts lets /api/cron/ through and this check is the only gate.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !autoBackupConfigured()) return Response.json({ skipped: "not configured" });
  if (!same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const b = await runBackup();
  return Response.json({ ok: true, name: b.name, size: b.size });
}
