import { addDays, type GEvent } from "./events";
import { gapi } from "./client";

export type CalendarInfo = { id: string; name: string; primary: boolean; writable: boolean; colour: string | null };

const enc = encodeURIComponent;

/** The owner's calendars. The primary one is always called "primary" here so settings and links stay stable. */
export async function listCalendars(userId: number): Promise<CalendarInfo[]> {
  const out: CalendarInfo[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 5; i++) {
    const r = await gapi<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string; backgroundColor?: string }[]; nextPageToken?: string }>(
      userId, "/calendar/v3/users/me/calendarList", { search: { maxResults: "250", pageToken } });
    for (const c of r?.items ?? []) {
      out.push({
        id: c.primary ? "primary" : c.id, name: c.summaryOverride || c.summary || c.id, primary: !!c.primary,
        writable: c.accessRole === "owner" || c.accessRole === "writer", colour: c.backgroundColor ?? null,
      });
    }
    pageToken = r?.nextPageToken;
    if (!pageToken) break;
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

/** Events from `fromDate` (Malaysia date) for `days` days ahead, recurring events expanded, in start order. Follows pagination. */
export async function listEvents(userId: number, calendarId: string, fromDate: string, days = 180): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r = await gapi<{ items?: GEvent[]; nextPageToken?: string }>(userId, `/calendar/v3/calendars/${enc(calendarId)}/events`, {
      search: {
        singleEvents: "true", orderBy: "startTime", maxResults: "250", showDeleted: "false", pageToken,
        timeMin: `${fromDate}T00:00:00+08:00`, timeMax: `${addDays(fromDate, days)}T23:59:59+08:00`,
      },
    });
    out.push(...(r?.items ?? []));
    pageToken = r?.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export async function getEvent(userId: number, calendarId: string, eventId: string): Promise<GEvent | null> {
  return gapi<GEvent>(userId, `/calendar/v3/calendars/${enc(calendarId)}/events/${enc(eventId)}`);
}
export async function insertEvent(userId: number, calendarId: string, body: unknown): Promise<GEvent> {
  return (await gapi<GEvent>(userId, `/calendar/v3/calendars/${enc(calendarId)}/events`, { method: "POST", body }))!;
}
export async function patchEvent(userId: number, calendarId: string, eventId: string, body: unknown): Promise<GEvent> {
  return (await gapi<GEvent>(userId, `/calendar/v3/calendars/${enc(calendarId)}/events/${enc(eventId)}`, { method: "PATCH", body }))!;
}
export async function deleteEvent(userId: number, calendarId: string, eventId: string): Promise<void> {
  await gapi(userId, `/calendar/v3/calendars/${enc(calendarId)}/events/${enc(eventId)}`, { method: "DELETE" });
}
