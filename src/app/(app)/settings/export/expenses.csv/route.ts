import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { csvResponse, expensesCsv, parseYear } from "@/lib/accountant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await requireSession();
  const year = parseYear(req.nextUrl.searchParams.get("year"));
  return csvResponse("expenses", year, await expensesCsv(year));
}
