import { requireSession } from "@/lib/auth";
import { isBackupName, readBackup } from "@/lib/autobackup";

export const dynamic = "force-dynamic";

// Download one automatic backup. Only names we generated are accepted, so nothing else can be read through this route.
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  await requireSession();
  const { name } = await params;
  if (!isBackupName(name)) return new Response("Not found", { status: 404 });
  const body = await readBackup(name);
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(body as BodyInit, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
