import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getConnection } from "@/lib/google/client";
import { googleConfigured } from "@/lib/google/config";
import { colourName } from "@/lib/google/colours";
import { refreshInbox } from "@/lib/google/inbox";
import { ActionButton } from "../invoices/ActionButton";
import { fmtLocal, ChangePanel } from "./ui";
import { InboxRow } from "./InboxRow";
import { restoreIgnored } from "./actions";

export const dynamic = "force-dynamic";

function Notice({ children, testid }: { children: React.ReactNode; testid: string }) {
  return <div className="card grid gap-2 text-sm" data-testid={testid}>{children}</div>;
}

export default async function CalendarInboxPage() {
  await requireSession();
  const title = <h1 className="page-title">Calendar inbox</h1>;
  if (!googleConfigured()) return <div className="grid gap-4 max-w-2xl">{title}<Notice testid="inbox-unconfigured"><p className="text-muted">Google Calendar sync is not set up on this site.</p></Notice></div>;
  const conn = await getConnection();
  if (!conn) {
    return (
      <div className="grid gap-4 max-w-2xl">{title}
        <Notice testid="inbox-not-connected">
          <p>Connect Google Calendar to see your calendar entries here and add them as jobs or bookings.</p>
          <Link href="/settings" className="btn w-full sm:w-fit" data-testid="inbox-go-settings">Open Settings</Link>
        </Notice>
      </div>
    );
  }
  if (conn.needsReconnect) {
    return (
      <div className="grid gap-4 max-w-2xl">{title}
        <Notice testid="inbox-reconnect"><p className="text-badtext">Google no longer accepts the saved sign-in. Connect Google Calendar again to keep going.</p>
          <a href="/api/google/start" className="btn w-full sm:w-fit">Reconnect Google Calendar</a></Notice>
      </div>
    );
  }

  const r = await refreshInbox(conn);
  if (!r.ok) {
    return (
      <div className="grid gap-4 max-w-2xl">{title}
        <Notice testid={r.needsReconnect ? "inbox-reconnect" : "inbox-error"}>
          <p className="text-badtext" role="alert">{r.error}</p>
          {r.needsReconnect ? <a href="/api/google/start" className="btn w-full sm:w-fit">Reconnect Google Calendar</a> : <Link href="/calendar" className="btn btn-ghost w-full sm:w-fit">Try again</Link>}
        </Notice>
      </div>
    );
  }
  const names = (k: string) => Object.entries(conn.colourMap).filter(([, v]) => v === k).map(([id]) => colourName(id)).join(", ") || "none";
  return (
    <div className="grid gap-4 max-w-2xl min-w-0">
      {title}
      <p className="text-sm text-muted" data-testid="inbox-legend">
        From {conn.email}, {conn.lookbackDays ? `the last ${conn.lookbackDays} days and` : "from today and"} the next 6 months.
        Freelance = {names("freelance")}. Own project = {names("own")}.
      </p>
      {r.errors.map((e) => <p key={e} role="alert" className="text-badtext text-sm" data-testid="inbox-partial-error">{e}</p>)}

      {r.changes.length > 0 && (
        <section className="grid gap-3" aria-label="Changed in Google Calendar" data-testid="inbox-changes">
          {r.changes.map((c) => (
            <ChangePanel key={c.link.id} link={c.link} diffs={c.diffs} name={c.name} kind={c.link.kind as "gig" | "booking"} id={(c.link.gig_id ?? c.link.booking_id)!} />
          ))}
        </section>
      )}

      {r.items.length === 0 ? (
        <Notice testid="inbox-empty"><p className="font-semibold">Nothing to add</p><p className="text-muted">Entries in your freelance and own-project colours will show up here.</p></Notice>
      ) : (
        <ul className="grid gap-3" data-testid="inbox-list" aria-label="Calendar entries to add">
          {r.items.map((it) => <InboxRow key={`${it.calendarId}|${it.eventId}`} item={it} />)}
        </ul>
      )}

      {r.ignored.length > 0 && (
        <details className="card" data-testid="inbox-ignored">
          <summary className="cursor-pointer min-h-11 flex items-center text-sm font-semibold">Ignored ({r.ignored.length})</summary>
          <ul className="grid gap-2 pt-2">
            {r.ignored.map((i) => (
              <li key={i.linkId} className="flex items-center justify-between gap-3 text-sm" data-testid={`ignored-${i.linkId}`}>
                <span className="min-w-0 break-words">{i.summary}<span className="block text-xs text-muted">{fmtLocal(i.start)}</span></span>
                <ActionButton action={restoreIgnored.bind(null, i.linkId)} label="Restore" testid={`ignored-restore-${i.linkId}`} className="btn btn-ghost shrink-0" />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
