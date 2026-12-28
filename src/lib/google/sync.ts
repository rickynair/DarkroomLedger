import { cache } from "react";
import { query, queryOne } from "../db";
import { rm } from "../money";
import { activeConnection, GoogleApiError, GoogleAuthError, recordGoogleError, recordGoogleOk, type Connection } from "./client";
import { appOrigin } from "./config";
import { colourForKind } from "./colours";
import { deleteEvent, getEvent, insertEvent, patchEvent } from "./calendar";
import {
  bookingDraft, diffAgainstSnapshot, draftEnd, draftStart, eventWhen, gigDraft, klLocal, toGoogleBody, ampmOf,
  type BookingForEvent, type Diff, type EventDraft, type GEvent, type GigForEvent,
} from "./events";

/** App -> Google Calendar. Every function here is best effort: it returns a result instead of throwing, so saving in the app never fails because of Google. */

export type SyncKind = "gig" | "booking";
export type SyncResult = { ok: boolean; skipped?: boolean; created: number; updated: number; error?: string };
const SKIPPED: SyncResult = { ok: true, skipped: true, created: 0, updated: 0 };
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);

export type LinkRow = {
  id: number; google_calendar_id: string; google_event_id: string; kind: "gig" | "booking" | "ignored"; gig_id: number | null; booking_id: number | null;
  event_pos: number; etag: string | null; google_updated: string | null; event_start: string | null; event_end: string | null; location: string; summary: string;
};

const snapshotOf = (ev: GEvent) => ({
  etag: ev.etag ?? null, updated: ev.updated ?? null,
  start: eventStartString(ev), end: eventEndString(ev), location: ev.location ?? "", summary: ev.summary ?? "",
});
const eventStartString = (ev: GEvent) => klLocal(ev.start);
const eventEndString = (ev: GEvent) => klLocal(ev.end);

/** Remember an event as the last synced state of a link. */
export async function writeLink(l: { calendarId: string; eventId: string; kind: LinkRow["kind"]; gigId?: number | null; bookingId?: number | null; pos?: number }, ev: GEvent) {
  const s = snapshotOf(ev);
  await query(
    `insert into calendar_links (google_calendar_id, google_event_id, kind, gig_id, booking_id, event_pos, etag, google_updated, event_start, event_end, location, summary)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (google_calendar_id, google_event_id) do update set kind = $3, gig_id = $4, booking_id = $5, event_pos = $6,
       etag = $7, google_updated = $8, event_start = $9, event_end = $10, location = $11, summary = $12`,
    [l.calendarId, l.eventId, l.kind, l.gigId ?? null, l.bookingId ?? null, l.pos ?? 0, s.etag, s.updated, s.start, s.end, s.location, s.summary],
  );
}
export async function refreshSnapshot(linkId: number, ev: GEvent) {
  const s = snapshotOf(ev);
  await query("update calendar_links set etag=$2, google_updated=$3, event_start=$4, event_end=$5, location=$6, summary=$7 where id=$1",
    [linkId, s.etag, s.updated, s.start, s.end, s.location, s.summary]);
}

export const linksFor = cache((kind: SyncKind, id: number) =>
  query<LinkRow>(`select * from calendar_links where kind = $1 and ${kind === "gig" ? "gig_id" : "booking_id"} = $2 order by event_pos, id`, [kind, id]));

const failure = async (c: Connection, e: unknown): Promise<SyncResult> => {
  const msg = e instanceof GoogleAuthError || e instanceof GoogleApiError ? e.message : "Something went wrong talking to Google Calendar.";
  if (!(e instanceof GoogleAuthError)) await recordGoogleError(c.userId, msg);
  return { ok: false, created: 0, updated: 0, error: msg };
};

/** Write one draft to Google: patch the linked entry (or create it again if it was deleted there), else insert. */
async function upsert(c: Connection, draft: EventDraft, link: LinkRow | undefined, target: { kind: SyncKind; id: number; pos: number }): Promise<"created" | "updated"> {
  if (link) {
    try {
      const ev = await patchEvent(c.userId, link.google_calendar_id, link.google_event_id, toGoogleBody(draft));
      await refreshSnapshot(link.id, ev);
      return "updated";
    } catch (e) {
      if (!(e instanceof GoogleApiError) || (e.status !== 404 && e.status !== 410)) throw e;
      await query("delete from calendar_links where id = $1", [link.id]); // deleted in Google: create it again
    }
  }
  const cal = c.writeCalendarId;
  const ev = await insertEvent(c.userId, cal, toGoogleBody(draft, colourForKind(c.colourMap, draft.colorKind)));
  await writeLink({ calendarId: cal, eventId: ev.id, kind: target.kind, gigId: target.kind === "gig" ? target.id : null, bookingId: target.kind === "booking" ? target.id : null, pos: target.pos }, ev);
  return "created";
}

type GigRow = Omit<GigForEvent, "shoot_date" | "payment_amount" | "start_time" | "end_time"> & {
  shoot_date: string | null; payment_amount: string; start_time: string | null; end_time: string | null;
};

type DraftItem = { pos: number; draft: EventDraft };

/** What the app wants on the calendar for a job: nothing without a shoot date. */
async function gigDrafts(gigId: number): Promise<DraftItem[]> {
  const g = await queryOne<GigRow>("select id, name, owner_name, owner_contact, shoot_date, shoot_time, start_time, end_time, location, shooter_role, payment_amount, notes from freelance_gigs where id = $1", [gigId]);
  if (!g || !g.shoot_date) return [];
  return [{ pos: 0, draft: gigDraft({ ...g, shoot_date: g.shoot_date, start_time: hhmm(g.start_time), end_time: hhmm(g.end_time), payment_amount: Number(g.payment_amount) }, await appOrigin(), rm(g.payment_amount)) }];
}

/** One draft per dated booking event, plus the booking status. */
async function bookingDrafts(bookingId: number): Promise<{ status: string; items: DraftItem[] } | null> {
  const b = await queryOne<{ id: number; title: string; status: string; notes: string; c_name: string | null; c_name2: string | null; phone: string | null; email: string | null }>(
    `select b.id, b.title, b.status, b.notes, c.name c_name, c.name2 c_name2, c.phone, c.email from bookings b left join clients c on c.id = b.client_id where b.id = $1`, [bookingId]);
  if (!b) return null;
  const evs = await query<{ position: number; label: string; event_date: string | null; start_time: string | null; end_time: string | null; venue: string; crew: string; notes: string }>(
    "select position, label, event_date, start_time, end_time, venue, crew, notes from booking_events where booking_id = $1 and event_date is not null order by position, id", [bookingId]);
  const origin = await appOrigin();
  const clientName = b.c_name ? (b.c_name2 ? `${b.c_name} & ${b.c_name2}` : b.c_name) : "";
  const info: BookingForEvent = { id: b.id, title: b.title, status: b.status, notes: b.notes, clientName, clientContact: [b.phone, b.email].filter(Boolean).join(" \u00b7 "), eventCount: evs.length };
  return {
    status: b.status,
    items: evs.map((e) => ({
      pos: e.position,
      draft: bookingDraft(info, { label: e.label, date: e.event_date!, startTime: hhmm(e.start_time), endTime: hhmm(e.end_time), venue: e.venue, crew: e.crew, notes: e.notes }, origin),
    })),
  };
}

/** Drafts for the "Add to Google Calendar" template links (work without any sign-in). */
export async function templateDrafts(kind: SyncKind, id: number): Promise<DraftItem[]> {
  return kind === "gig" ? gigDrafts(id) : ((await bookingDrafts(id))?.items ?? []);
}

/** Create/update the Google entry for a freelance job. `force` ignores the "create entries from the app" switch (manual button). */
export async function syncGig(gigId: number, opts: { force?: boolean } = {}): Promise<SyncResult> {
  const c = await activeConnection();
  if (!c || (!c.pushEnabled && !opts.force)) return SKIPPED;
  try {
    const [item] = await gigDrafts(gigId);
    if (!item) return SKIPPED; // nothing to put on a calendar without a date
    const [link] = await linksFor("gig", gigId);
    const r = await upsert(c, item.draft, link, { kind: "gig", id: gigId, pos: 0 });
    await recordGoogleOk(c.userId);
    return { ok: true, created: r === "created" ? 1 : 0, updated: r === "updated" ? 1 : 0 };
  } catch (e) {
    return failure(c, e);
  }
}

/** Create/update one Google entry per dated booking event. A cancelled booking keeps its entries and gets a note instead. */
export async function syncBooking(bookingId: number, opts: { force?: boolean } = {}): Promise<SyncResult> {
  const c = await activeConnection();
  if (!c || (!c.pushEnabled && !opts.force)) return SKIPPED;
  try {
    const d = await bookingDrafts(bookingId);
    if (!d) return SKIPPED;
    const links = await linksFor("booking", bookingId);
    let created = 0, updated = 0;

    if (d.status === "cancelled") {
      const note = "Cancelled in Darkroom Ledger. Delete this entry if you no longer need it.";
      for (const l of links) {
        const live = await getEvent(c.userId, l.google_calendar_id, l.google_event_id).catch(() => null);
        if (live && !(live.description ?? "").startsWith(note)) {
          const ev = await patchEvent(c.userId, l.google_calendar_id, l.google_event_id, { description: `${note}\n\n${live.description ?? ""}`.trim() });
          await refreshSnapshot(l.id, ev); updated++;
        }
      }
      await recordGoogleOk(c.userId);
      return { ok: true, created, updated };
    }

    // Entries for events that no longer exist are unlinked, not deleted: the owner decides what happens to them in Google.
    await query("delete from calendar_links where kind = 'booking' and booking_id = $1 and not (event_pos = any($2::int[]))", [bookingId, d.items.map((i) => i.pos)]);
    for (const it of d.items) {
      const r = await upsert(c, it.draft, links.find((l) => l.event_pos === it.pos), { kind: "booking", id: bookingId, pos: it.pos });
      if (r === "created") created++; else updated++;
    }
    await recordGoogleOk(c.userId);
    return { ok: true, created, updated };
  } catch (e) {
    return failure(c, e);
  }
}

/** Tie a job/booking that was just created from a calendar entry to that entry (so no second entry is made later). False when the entry is already linked. */
export async function linkImported(kind: SyncKind, targetId: number, calendarId: string, eventId: string, pos = 0): Promise<boolean> {
  const taken = await queryOne<{ id: number }>(
    "select id from calendar_links where google_calendar_id = $1 and google_event_id = $2 and (gig_id is not null or booking_id is not null or kind = 'ignored')", [calendarId, eventId]);
  if (taken) return false;
  const c = await activeConnection();
  const ev = c ? await getEvent(c.userId, calendarId, eventId).catch(() => null) : null;
  if (ev) await writeLink({ calendarId, eventId, kind, gigId: kind === "gig" ? targetId : null, bookingId: kind === "booking" ? targetId : null, pos }, ev);
  else await writeLink({ calendarId, eventId, kind, gigId: kind === "gig" ? targetId : null, bookingId: kind === "booking" ? targetId : null, pos }, { id: eventId });
  return true;
}

export const syncItem = (kind: SyncKind, id: number, opts: { force?: boolean } = {}) => (kind === "gig" ? syncGig(id, opts) : syncBooking(id, opts));

/** Delete the Google entries of a job/booking (only ever called when the owner asks) and forget the links. */
export async function removeCalendarEntries(kind: SyncKind, id: number): Promise<SyncResult> {
  const links = await linksFor(kind, id);
  if (!links.length) return SKIPPED;
  const c = await activeConnection();
  let deleted = 0;
  if (c) {
    try {
      for (const l of links) {
        try { await deleteEvent(c.userId, l.google_calendar_id, l.google_event_id); deleted++; } catch (e) {
          if (!(e instanceof GoogleApiError) || (e.status !== 404 && e.status !== 410)) throw e;
        }
      }
    } catch (e) { return failure(c, e); }
  }
  await query("delete from calendar_links where id = any($1::int[])", [links.map((l) => l.id)]);
  return { ok: true, created: 0, updated: deleted };
}

/** Forget the links of a deleted job/booking without touching Google. */
export const forgetLinks = (kind: SyncKind, id: number) =>
  query(`delete from calendar_links where kind = $1 and ${kind === "gig" ? "gig_id" : "booking_id"} = $2`, [kind, id]).catch(() => []);

/* ----------------------- changed in Google --------------------------- */

export type LinkChange = { link: LinkRow; event: GEvent; diffs: Diff[] };

/** Is this event different from what we last synced? Only when Google's etag moved AND start/location/title differ. */
export function changeFor(link: LinkRow, ev: GEvent): LinkChange | null {
  if (ev.status === "cancelled" || !link.etag || ev.etag === link.etag) return null;
  const diffs = diffAgainstSnapshot(link, ev);
  return diffs.length ? { link, event: ev, diffs } : null;
}

/** Live check of the entries linked to one job/booking (best effort: a Google problem just means "no news"). */
export async function changesFor(kind: SyncKind, id: number): Promise<LinkChange[]> {
  const c = await activeConnection();
  if (!c) return [];
  const out: LinkChange[] = [];
  try {
    for (const l of await linksFor(kind, id)) {
      const ev = await getEvent(c.userId, l.google_calendar_id, l.google_event_id).catch((e) => { if (e instanceof GoogleAuthError) throw e; return null; });
      const ch = ev && changeFor(l, ev);
      if (ch) out.push(ch);
    }
  } catch {}
  return out;
}

/** "Update the app": copy start, location and title from Google onto the job/booking. */
export async function applyGoogleToApp(linkId: number): Promise<{ ok: boolean; error?: string }> {
  const c = await activeConnection();
  if (!c) return { ok: false, error: "Google Calendar is not connected." };
  const l = await queryOne<LinkRow>("select * from calendar_links where id = $1", [linkId]);
  if (!l || l.kind === "ignored") return { ok: false, error: "That calendar link no longer exists." };
  let ev: GEvent | null;
  try { ev = await getEvent(c.userId, l.google_calendar_id, l.google_event_id); } catch { return { ok: false, error: "Could not read the entry from Google Calendar." }; }
  if (!ev) return { ok: false, error: "That calendar entry no longer exists." };
  const when = eventWhen(ev);
  if (when && l.kind === "gig" && l.gig_id) {
    const g = await queryOne<{ owner_name: string; name: string }>("select owner_name, name from freelance_gigs where id = $1", [l.gig_id]);
    if (!g) return { ok: false, error: "That job no longer exists." };
    let name = (ev.summary ?? "").trim() || g.name;
    const prefix = `${g.owner_name.trim()} – `;
    if (g.owner_name.trim() && name.startsWith(prefix) && name.length > prefix.length) name = name.slice(prefix.length);
    await query(
      `update freelance_gigs set name = $2, shoot_date = $3, start_time = $4, end_time = $5, shoot_time = $6, location = $7, updated_at = now() where id = $1`,
      [l.gig_id, name, when.date, when.startTime, when.endTime, when.allDay ? "" : ampmOf(when.startTime), ev.location ?? ""]);
  } else if (when && l.kind === "booking" && l.booking_id) {
    const n = await queryOne<{ n: string }>("select count(*)::text n from booking_events where booking_id = $1", [l.booking_id]);
    await query(
      `update booking_events set event_date = $3, start_time = $4, end_time = $5, venue = $6 where booking_id = $1 and position = $2`,
      [l.booking_id, l.event_pos, when.date, when.startTime, when.endTime, ev.location ?? ""]);
    if (Number(n?.n) === 1 && ev.summary?.trim()) await query("update bookings set title = $2, updated_at = now() where id = $1", [l.booking_id, ev.summary.trim()]);
    else await query("update bookings set updated_at = now() where id = $1", [l.booking_id]);
  }
  await refreshSnapshot(l.id, ev);
  return { ok: true };
}

/** "Keep as it is": accept Google's current state as the new baseline without changing the app. */
export async function acceptGoogleState(linkId: number): Promise<void> {
  const c = await activeConnection();
  const l = await queryOne<LinkRow>("select * from calendar_links where id = $1", [linkId]);
  if (!c || !l) return;
  const ev = await getEvent(c.userId, l.google_calendar_id, l.google_event_id).catch(() => null);
  if (ev) await refreshSnapshot(l.id, ev);
}

export { draftStart, draftEnd };
