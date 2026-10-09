"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { activeConnection } from "@/lib/google/client";
import { getEvent } from "@/lib/google/calendar";
import { eventWhen } from "@/lib/google/events";
import { acceptGoogleState, applyGoogleToApp, removeCalendarEntries, syncItem, writeLink, type SyncKind } from "@/lib/google/sync";

export type CalState = { ok?: string; error?: string } | null;

const refresh = (kind?: SyncKind, id?: number) => {
  revalidatePath("/calendar"); revalidatePath("/"); revalidatePath("/bookings");
  if (kind === "gig" && id) revalidatePath(`/gigs/${id}/edit`);
  if (kind === "booking" && id) revalidatePath(`/bookings/${id}`);
};
const kindOf = (v: unknown): SyncKind | null => (v === "gig" || v === "booking" ? v : null);

/** Ignore: remember the entry so it never shows up in the inbox again (it can be restored from the Ignored list). */
export async function ignoreEvent(cal: string, eventId: string, _prev: CalState): Promise<CalState> {
  await requireSession();
  const c = await activeConnection();
  const ev = c ? await getEvent(c.userId, cal, eventId).catch(() => null) : null;
  await writeLink({ calendarId: cal, eventId, kind: "ignored" }, ev ?? { id: eventId });
  refresh();
  return { ok: "Ignored." };
}

export async function restoreIgnored(linkId: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  await query("delete from calendar_links where id = $1 and kind = 'ignored'", [linkId]);
  refresh();
  return { ok: "Restored." };
}

/** "Link existing": the entry is already in the app, so tie them together instead of creating a duplicate. */
export async function linkExisting(cal: string, eventId: string, kind: SyncKind, targetId: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  const c = await activeConnection();
  const ev = c ? await getEvent(c.userId, cal, eventId).catch(() => null) : null;
  if (!ev) return { error: "Could not read that calendar entry from Google." };
  const when = eventWhen(ev);
  let pos = 0;
  if (kind === "gig") {
    if (!await queryOne("select 1 x from freelance_gigs where id = $1", [targetId])) return { error: "That job no longer exists." };
  } else {
    const e = await queryOne<{ position: number }>(
      `select position from booking_events e where booking_id = $1 and not exists (select 1 from calendar_links l where l.booking_id = e.booking_id and l.event_pos = e.position)
       order by (event_date = $2::date) desc nulls last, position limit 1`, [targetId, when?.date ?? null]);
    if (!e) return { error: "That booking has no free event to link." };
    pos = e.position;
  }
  await writeLink({ calendarId: cal, eventId, kind, gigId: kind === "gig" ? targetId : null, bookingId: kind === "booking" ? targetId : null, pos }, ev);
  refresh(kind, targetId);
  return { ok: "Linked." };
}

/** The manual button on a job/booking page, and "Retry" after a failed save. Works even when the "create entries" switch is off. */
export async function syncNowAction(kind: SyncKind, id: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  const r = await syncItem(kind, id, { force: true });
  refresh(kind, id);
  if (!r.ok) return { error: r.error ?? "The calendar entry could not be saved." };
  if (r.skipped) return { error: kind === "gig" ? "Add a shoot date first." : "Add an event with a date first." };
  return { ok: r.created ? "Added to Google Calendar." : "Calendar entry updated." };
}

/** "Update the app" for a changed calendar entry. */
export async function updateAppFromCalendar(linkId: number, kind: SyncKind, id: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  const r = await applyGoogleToApp(linkId);
  refresh(kind, id);
  return r.ok ? { ok: "The app now matches your calendar." } : { error: r.error };
}

/** "Update the calendar" for a changed calendar entry. */
export async function updateCalendarFromApp(kind: SyncKind, id: number, _prev: CalState): Promise<CalState> {
  return syncNowAction(kind, id, _prev);
}

/** "Keep as it is": accept Google's state as the new baseline and leave the app alone. */
export async function keepAsIs(linkId: number, kind: SyncKind, id: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  await acceptGoogleState(linkId);
  refresh(kind, id);
  return { ok: "Okay, left as it is." };
}

export async function removeEntriesAction(kind: SyncKind, id: number, _prev: CalState): Promise<CalState> {
  await requireSession();
  if (!kindOf(kind)) return { error: "Unknown item." };
  const r = await removeCalendarEntries(kind, id);
  refresh(kind, id);
  return r.ok ? { ok: "Removed from Google Calendar." } : { error: r.error };
}
