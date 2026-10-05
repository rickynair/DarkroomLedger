import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { todayKL } from "@/lib/dates";

export const dynamic = "force-dynamic";

// Everything the owner entered, as one JSON file. Passwords and assistant history are left out.
const TABLES = [
  "business_profile", "clients", "categories", "catalog_items", "terms", "documents", "document_events", "document_items",
  "payment_stages", "payments", "bookings", "booking_events", "vendors", "booking_costs", "freelance_gigs",
  "document_adjustments", "audit_log",
];

export async function GET() {
  await requireSession();
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await query(`select * from ${t}`);
  const body = JSON.stringify({ app: "Darkroom Ledger", exportedOn: todayKL(), tables: data }, null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="darkroom-ledger-backup-${todayKL()}.json"`,
      "cache-control": "no-store",
    },
  });
}
