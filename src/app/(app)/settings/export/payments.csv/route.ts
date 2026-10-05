import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { csvResponse, paymentsCsv, parseYear } from "@/lib/accountant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await requireSession();
  const year = parseYear(req.nextUrl.searchParams.get("year"));
  return csvResponse("payments", year, await paymentsCsv(year));
}
