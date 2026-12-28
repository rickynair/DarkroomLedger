import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { parseYear } from "@/lib/accountant";
import { yearEndZip } from "@/lib/yearend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  await requireSession();
  const year = parseYear(req.nextUrl.searchParams.get("year"));
  const zip = await yearEndZip(year);
  return new Response(new Uint8Array(zip), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="year-end-${year}.zip"`, "Cache-Control": "private, no-store" },
  });
}
