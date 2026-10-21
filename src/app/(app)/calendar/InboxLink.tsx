import Link from "next/link";
import { getConnection, inboxIsStale } from "@/lib/google/client";
import { googleConfigured } from "@/lib/google/config";
import { InboxRefresher } from "./InboxRefresher";

const plural = (n: number) => `${n} calendar ${n === 1 ? "entry" : "entries"} to add`;

/** Link to the calendar inbox from Home and Bookings. Only exists for a connected owner; the badge only when something is waiting.
 *  It shows the count saved by the last inbox check, so these pages never wait for Google. */
export async function CalendarInboxLink({ compact = false }: { compact?: boolean }) {
  if (!googleConfigured()) return null;
  const c = await getConnection();
  if (!c) return null;
  const n = c.inboxCount ?? 0;
  const stale = inboxIsStale(c);
  const ageDays = Math.floor((Date.now() - c.connectedAt.getTime()) / 86400000);
  const base = c.needsReconnect ? "Reconnect Google Calendar" : n > 0 ? plural(n) : "Nothing new to add";
  // While the Google app is in Testing mode the sign-in lapses after 7 days, so nudge a couple of days early.
  const sub = !c.needsReconnect && ageDays >= 5 ? `${base} · sign-in is ${ageDays} days old, reconnect in Settings` : base;
  if (compact) {
    return (
      <>
        <Link href="/calendar" data-testid="bookings-calendar-link" className="text-sm text-amber underline min-h-11 inline-flex items-center gap-2 w-fit">
          Calendar inbox{n > 0 && !c.needsReconnect ? ` · ${n} to add` : ""}
        </Link>
        {stale && <InboxRefresher />}
      </>
    );
  }
  return (
    <>
      <Link href="/calendar" data-testid="home-calendar" className="card flex items-center justify-between gap-3 min-h-14 hover:bg-surface2">
        <span className="grid">
          <span className="font-semibold">Calendar inbox</span>
          <span className="text-xs text-muted" data-testid="home-calendar-line">{sub}</span>
        </span>
        {n > 0 && !c.needsReconnect ? (
          <span data-testid="home-calendar-badge" aria-label={plural(n)}
            className="min-w-6 h-6 px-1.5 rounded-full bg-accent-solid text-[color:var(--on-accent)] text-xs font-bold grid place-items-center">{n}</span>
        ) : <span className="text-muted" aria-hidden="true">&rsaquo;</span>}
      </Link>
      {stale && <InboxRefresher />}
    </>
  );
}
