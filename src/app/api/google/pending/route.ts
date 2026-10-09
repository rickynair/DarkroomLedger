import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { activeConnection } from "@/lib/google/client";
import { refreshInbox } from "@/lib/google/inbox";

export const dynamic = "force-dynamic";

/** How many calendar entries are waiting to be added (also refreshes the count shown on Home). Returns counts only, never tokens. */
export async function GET() {
  await requireSession();
  const c = await activeConnection();
  if (!c) return NextResponse.json({ connected: false, count: 0 });
  const r = await refreshInbox(c);
  return NextResponse.json({ connected: true, count: r.ok ? r.items.length : (c.inboxCount ?? 0), error: r.ok ? null : r.error });
}
