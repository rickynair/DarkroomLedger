import Link from "next/link";
import { getConnection } from "@/lib/google/client";
import { googleConfigured } from "@/lib/google/config";
import { changesFor, linksFor, templateDrafts, type SyncKind } from "@/lib/google/sync";
import { templateUrl } from "@/lib/google/events";
import { ActionButton } from "../invoices/ActionButton";
import { removeEntriesAction, syncNowAction } from "./actions";
import { ChangePanel } from "./ui";

/** Google Calendar block on a job or booking page: add/update the entry, changes made in Google, and the fallback link when not connected. */
export async function CalendarCard({ kind, id, fail }: { kind: SyncKind; id: number; fail?: boolean }) {
  const [conn, drafts, links] = await Promise.all([googleConfigured() ? getConnection() : Promise.resolve(null), templateDrafts(kind, id), linksFor(kind, id)]);
  const live = !!conn && !conn.needsReconnect;
  const changes = live ? await changesFor(kind, id) : [];
  const noun = kind === "gig" ? "job" : "booking";
  return (
    <section className="card grid gap-3" aria-label="Google Calendar" data-testid="calendar-card">
      <h2 className="font-semibold">Google Calendar</h2>
      {fail && (
        <div role="alert" className="grid gap-2 text-sm" data-testid="calendar-fail">
          <p className="text-badtext">Saved, but the calendar entry failed{conn?.lastError ? `: ${conn.lastError}` : "."}</p>
          <ActionButton action={syncNowAction.bind(null, kind, id)} label="Retry" testid="calendar-retry" className="btn w-full sm:w-fit" />
        </div>
      )}
      {changes.map((c) => <ChangePanel key={c.link.id} link={c.link} diffs={c.diffs} kind={kind} id={id} />)}
      {conn?.needsReconnect && (
        <p className="text-sm text-badtext" data-testid="calendar-reconnect">
          Google Calendar needs to be connected again. <a href="/api/google/start" className="underline">Reconnect</a>
        </p>
      )}
      {live ? (
        <>
          {drafts.length === 0 ? (
            <p className="text-sm text-muted">{kind === "gig" ? "Add a shoot date to put this job on your calendar." : "Add an event with a date to put this booking on your calendar."}</p>
          ) : (
            <ActionButton action={syncNowAction.bind(null, kind, id)} label={links.length ? "Update calendar entry" : "Add to Google Calendar"} testid="calendar-sync" className="btn btn-ghost w-full sm:w-fit" />
          )}
          {links.length > 0 && (
            <ActionButton action={removeEntriesAction.bind(null, kind, id)} label="Remove from Google Calendar" testid="calendar-remove" className="btn btn-ghost btn-danger w-full sm:w-fit"
              confirmText={`Delete the Google Calendar ${links.length === 1 ? "entry" : "entries"} for this ${noun}? The ${noun} itself stays.`} />
          )}
          <p className="text-xs text-muted">{links.length ? `${links.length === 1 ? "Linked to 1 calendar entry" : `Linked to ${links.length} calendar entries`} in ${conn!.email}.` : `Goes to ${conn!.email}.`}</p>
        </>
      ) : (
        <div className="grid gap-2">
          {drafts.length === 0 ? (
            <p className="text-sm text-muted">Add a date to get an &ldquo;Add to Google Calendar&rdquo; link.</p>
          ) : drafts.map((d) => (
            <a key={d.pos} href={templateUrl(d.draft)} target="_blank" rel="noopener noreferrer" className="btn btn-ghost w-full sm:w-fit" data-testid={`calendar-template-${d.pos}`}>
              Add to Google Calendar{drafts.length > 1 ? ` (${d.draft.summary})` : ""}
            </a>
          ))}
          {googleConfigured() && !conn && <p className="text-xs text-muted">Want entries added automatically, with colours? <Link href="/settings" className="underline min-h-11 inline-flex items-center">Connect Google Calendar</Link></p>}
        </div>
      )}
    </section>
  );
}

/** The small notice after a save, e.g. "Calendar entry updated". `fail` is handled inside the card with its Retry button. */
export function calNotice(cal: string | undefined) {
  return cal === "created" ? "Added to Google Calendar." : cal === "updated" ? "Calendar entry updated." : cal === "linked" ? "Linked to your calendar entry." : cal === "deletefailed" ? "Deleted, but the Google Calendar entry could not be removed. Remove it in Google Calendar." : null;
}

/** Notice shown after saving: what happened in Google Calendar, with Retry when it failed. */
export async function CalendarNotice({ cal, kind, id }: { cal?: string; kind: SyncKind; id: number }) {
  if (!cal) return null;
  if (cal === "failed" && Number.isInteger(id)) {
    const conn = await getConnection();
    return (
      <div role="alert" className="card grid gap-2 text-sm border-bad" data-testid="calendar-fail">
        <p className="text-badtext">Saved, but the calendar entry failed{conn?.lastError ? `: ${conn.lastError}` : "."}</p>
        <ActionButton action={syncNowAction.bind(null, kind, id)} label="Retry" testid="calendar-retry" className="btn w-full sm:w-fit" />
        {conn?.needsReconnect && <a href="/api/google/start" className="underline" data-testid="calendar-reconnect">Reconnect Google Calendar</a>}
      </div>
    );
  }
  const msg = calNotice(cal);
  return msg ? <p role="status" className="text-ok text-sm" data-testid="calendar-notice">{msg}</p> : null;
}
