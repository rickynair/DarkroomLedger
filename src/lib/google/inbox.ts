import { query } from "../db";
import { todayKL } from "../dates";
import { clientLabel } from "../clients";
import { GoogleAuthError, type Connection } from "./client";
import { getEvent, listEvents } from "./calendar";
import { colourName } from "./colours";
import { eventWhen, similarNames, suggestClient, type GEvent, type MatchClient } from "./events";
import { changeFor, type LinkChange, type LinkRow } from "./sync";

export type Suggestion = { id: number; label: string } | null;
export type Duplicate = { kind: "gig" | "booking"; id: number; name: string; date: string };
export type InboxItem = {
  calendarId: string; eventId: string; title: string; description: string; location: string;
  date: string; startTime: string | null; endTime: string | null; allDay: boolean;
  colorId: string; colourName: string; kind: "freelance" | "own";
  suggestFreelance: Suggestion; suggestOwn: Suggestion; duplicates: Duplicate[];
};
export type IgnoredItem = { linkId: number; summary: string; start: string | null };
export type InboxChange = LinkChange & { name: string; href: string };
export type InboxResult =
  | { ok: true; items: InboxItem[]; changes: InboxChange[]; ignored: IgnoredItem[]; errors: string[] }
  | { ok: false; error: string; needsReconnect: boolean };

const label = (c: MatchClient & { email?: string | null }) => clientLabel({ name: c.name, name2: c.name2, company: c.company });

/**
 * Reads the watched calendars and works out what still needs the owner's attention:
 * entries in a mapped colour that are not linked, not ignored, plus linked entries that changed in Google.
 */
export async function refreshInbox(conn: Connection): Promise<InboxResult> {
  const mapped = (id?: string) => (id && conn.colourMap[id] && conn.colourMap[id] !== "ignore" ? (conn.colourMap[id] as "freelance" | "own") : null);
  const from = addDaysLocal(todayKL(), -conn.lookbackDays);
  const found: { calendarId: string; ev: GEvent }[] = [];
  const errors: string[] = [];
  let authError: string | null = null;
  for (const cal of conn.watched.length ? conn.watched : ["primary"]) {
    try {
      for (const ev of await listEvents(conn.userId, cal, from)) found.push({ calendarId: cal, ev });
    } catch (e) {
      if (e instanceof GoogleAuthError) { authError = e.message; break; }
      errors.push(`${cal === "primary" ? "Your main calendar" : cal}: ${(e as Error).message}`);
    }
  }
  if (authError) return { ok: false, error: authError, needsReconnect: true };
  if (errors.length && errors.length >= (conn.watched.length || 1)) {
    await query("update google_connections set last_error = $2, last_error_at = now() where user_id = $1", [conn.userId, errors[0].slice(0, 500)]);
    return { ok: false, error: errors[0], needsReconnect: false };
  }

  const ids = found.map((f) => f.ev.id);
  const links = ids.length ? await query<LinkRow>("select * from calendar_links where google_event_id = any($1::text[])", [ids]) : [];
  const linkOf = (cal: string, id: string) => links.find((l) => l.google_calendar_id === cal && l.google_event_id === id);

  // Links whose job/booking was deleted behind our back are dropped, so their entries can be added again.
  const stale = links.filter((l) => (l.kind === "gig" && !l.gig_id) || (l.kind === "booking" && !l.booking_id));
  if (stale.length) await query("delete from calendar_links where id = any($1::int[])", [stale.map((l) => l.id)]);

  const todo: { calendarId: string; ev: GEvent; kind: "freelance" | "own"; when: NonNullable<ReturnType<typeof eventWhen>> }[] = [];
  const changes: InboxChange[] = [];
  for (const f of found) {
    if (f.ev.status === "cancelled") continue;
    const l = linkOf(f.calendarId, f.ev.id);
    if (l && !stale.includes(l)) {
      const ch = l.kind !== "ignored" ? changeFor(l, f.ev) : null;
      if (ch) {
        const name = l.kind === "gig"
          ? ((await query<{ name: string }>("select name from freelance_gigs where id = $1", [l.gig_id]))[0]?.name ?? "")
          : ((await query<{ title: string }>("select title from bookings where id = $1", [l.booking_id]))[0]?.title ?? "");
        changes.push({ ...ch, name, href: l.kind === "gig" ? `/gigs/${l.gig_id}/edit` : `/bookings/${l.booking_id}` });
      }
      continue;
    }
    const kind = mapped(f.ev.colorId);
    const when = eventWhen(f.ev);
    if (kind && when) todo.push({ calendarId: f.calendarId, ev: f.ev, kind, when });
  }

  const [own, free, gigs, bevs] = await Promise.all([
    query<MatchClient>("select id, name, name2, company, contact_person from clients where kind = 'own'"),
    query<MatchClient>("select id, name, name2, company, contact_person from clients where kind = 'freelance'"),
    query<{ id: number; name: string; owner_name: string; shoot_date: string }>(
      `select g.id, g.name, g.owner_name, g.shoot_date from freelance_gigs g where g.shoot_date = any($1::date[])
         and not exists (select 1 from calendar_links l where l.gig_id = g.id)`, [todo.map((t) => t.when.date)]),
    query<{ id: number; title: string; event_date: string }>(
      `select b.id, b.title, e.event_date from booking_events e join bookings b on b.id = e.booking_id where e.event_date = any($1::date[])
         and not exists (select 1 from calendar_links l where l.booking_id = b.id and l.event_pos = e.position)`, [todo.map((t) => t.when.date)]),
  ]);

  const items: InboxItem[] = todo.map((t) => {
    const title = (t.ev.summary ?? "").trim() || "(No title)";
    const text = `${title} ${t.ev.description ?? ""}`;
    const sf = suggestClient(text, free), so = suggestClient(text, own);
    const duplicates: Duplicate[] = [
      ...gigs.filter((g) => g.shoot_date === t.when.date && (similarNames(title, g.name) || similarNames(title, `${g.owner_name} ${g.name}`)))
        .map((g) => ({ kind: "gig" as const, id: g.id, name: g.name, date: g.shoot_date })),
      ...bevs.filter((b) => b.event_date === t.when.date && similarNames(title, b.title))
        .map((b) => ({ kind: "booking" as const, id: b.id, name: b.title, date: b.event_date })),
    ];
    return {
      calendarId: t.calendarId, eventId: t.ev.id, title, description: t.ev.description ?? "", location: t.ev.location ?? "",
      date: t.when.date, startTime: t.when.startTime, endTime: t.when.endTime, allDay: t.when.allDay,
      colorId: t.ev.colorId!, colourName: colourName(t.ev.colorId!), kind: t.kind,
      suggestFreelance: sf && { id: sf.id, label: label(sf) }, suggestOwn: so && { id: so.id, label: label(so) }, duplicates,
    };
  });
  items.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? ""));

  const ignored = (await query<LinkRow>("select * from calendar_links where kind = 'ignored' order by event_start desc nulls last, id desc limit 50"))
    .map((l) => ({ linkId: l.id, summary: l.summary || "(No title)", start: l.event_start }));

  await query("update google_connections set inbox_count = $2, inbox_checked_at = now(), last_sync_at = now(), last_error = $3, last_error_at = case when $3::text is null then null else now() end where user_id = $1",
    [conn.userId, items.length, errors[0] ?? null]);
  return { ok: true, items, changes, ignored, errors };
}

function addDaysLocal(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The event behind an "Add" click, for prefilling the form. Null when Google cannot be reached or the entry is gone. */
export async function eventForPrefill(conn: Connection, calendarId: string, eventId: string): Promise<GEvent | null> {
  return getEvent(conn.userId, calendarId, eventId).catch(() => null);
}
