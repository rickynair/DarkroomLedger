import { KL_TZ } from "./config";

/** Pure helpers: Google event shapes, the app's job/booking -> event mapping, matching and comparison. No I/O here. */

export type GTime = { date?: string; dateTime?: string; timeZone?: string };
export type GEvent = {
  id: string; status?: string; summary?: string; description?: string; location?: string; colorId?: string;
  etag?: string; updated?: string; htmlLink?: string; start?: GTime; end?: GTime;
};

const hhmm = (v: string | null | undefined) => (v ? v.slice(0, 5) : null);
const pad = (n: number) => String(n).padStart(2, "0");

/** A Google time as Malaysia local: "2026-10-12" for all-day, "2026-10-12T09:00" for timed. */
export function klLocal(t: GTime | undefined): string | null {
  if (!t) return null;
  if (t.date) return t.date;
  if (!t.dateTime) return null;
  const d = new Date(t.dateTime);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("sv-SE", { timeZone: KL_TZ, hour12: false }).slice(0, 16).replace(" ", "T");
}

export type EventWhen = { date: string; startTime: string | null; endTime: string | null; allDay: boolean };

/** Date and start/end time (Malaysia time) of a Google event, or null when it has no usable start. */
export function eventWhen(ev: Pick<GEvent, "start" | "end">): EventWhen | null {
  const s = klLocal(ev.start);
  if (!s) return null;
  const e = klLocal(ev.end);
  if (!s.includes("T")) return { date: s, startTime: null, endTime: null, allDay: true };
  const date = s.slice(0, 10);
  return { date, startTime: s.slice(11, 16), endTime: e && e.includes("T") && e.slice(0, 10) === date ? e.slice(11, 16) : null, allDay: false };
}

/** AM before noon, otherwise PM. */
export const ampmOf = (startTime: string | null): "" | "AM" | "PM" => (startTime ? (Number(startTime.slice(0, 2)) < 12 ? "AM" : "PM") : "");

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/* ------------------------------ drafts ---------------------------------- */

/** What the app wants Google to show for one calendar entry. */
export type EventDraft = {
  summary: string; location: string; description: string;
  date: string; startTime: string | null; endTime: string | null; // startTime null = all-day
  colorKind: "freelance" | "own";
};

export const DEFAULT_WINDOWS = { AM: ["09:00", "13:00"], PM: ["17:00", "22:00"] } as const;
const plusHours = (t: string, h: number) => {
  const m = Math.min(Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + h * 60, 23 * 60 + 59);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/** Times to use for an entry, plus a note when some of them were assumed. */
export function resolveTimes(start: string | null, end: string | null, ampm: "" | "AM" | "PM"): { start: string | null; end: string | null; note: string } {
  const s = hhmm(start), e = hhmm(end);
  if (s && e && e > s) return { start: s, end: e, note: "" };
  if (s) return { start: s, end: plusHours(s, 2), note: "End time not set in Darkroom Ledger: 2 hours assumed." };
  if (ampm) {
    const [a, b] = DEFAULT_WINDOWS[ampm];
    return { start: a, end: b, note: `No exact time set in Darkroom Ledger: the default ${ampm} window (${a}-${b}) is shown.` };
  }
  return { start: null, end: null, note: "No time set in Darkroom Ledger: shown as an all-day entry." };
}

const containsName = (title: string, name: string) => !!name.trim() && title.toLowerCase().includes(name.trim().toLowerCase());

export type GigForEvent = {
  id: number; name: string; owner_name: string; owner_contact: string; shoot_date: string; shoot_time: "" | "AM" | "PM";
  start_time: string | null; end_time: string | null; location: string; shooter_role: string; payment_amount: number; notes: string;
};

export function gigDraft(g: GigForEvent, origin: string, rmText: string): EventDraft {
  const t = resolveTimes(g.start_time, g.end_time, g.shoot_time);
  const client = g.owner_name.trim();
  const summary = client && !containsName(g.name, client) ? `${client} – ${g.name}` : g.name;
  const lines = [
    `Freelance shoot · ${g.shooter_role}`,
    `Payment: ${rmText}`,
    client ? `Client: ${client}${g.owner_contact.trim() ? ` · ${g.owner_contact.trim()}` : ""}` : "",
    t.note,
    g.notes.trim(),
    `Open in Darkroom Ledger: ${origin}/gigs/${g.id}/edit`,
  ];
  return { summary, location: g.location, description: lines.filter(Boolean).join("\n"), date: g.shoot_date, startTime: t.start, endTime: t.end, colorKind: "freelance" };
}

export type BookingForEvent = {
  id: number; title: string; status: string; notes: string; clientName: string; clientContact: string; eventCount: number;
};
export type BookingEventForEvent = { label: string; date: string; startTime: string | null; endTime: string | null; venue: string; crew: string; notes: string };

export function bookingDraft(b: BookingForEvent, e: BookingEventForEvent, origin: string): EventDraft {
  const t = e.startTime ? resolveTimes(e.startTime, e.endTime, "") : { start: null, end: null, note: "No time set in Darkroom Ledger: shown as an all-day entry." };
  const summary = b.eventCount > 1 && e.label.trim() ? `${b.title} – ${e.label.trim()}` : b.title;
  const lines = [
    "Own project",
    b.status === "enquiry" ? "Status: enquiry (not confirmed yet)" : "",
    b.clientName ? `Client: ${b.clientName}${b.clientContact ? ` · ${b.clientContact}` : ""}` : "",
    e.label.trim() && b.eventCount > 1 ? `Event: ${e.label.trim()}` : "",
    e.crew.trim() ? `Crew: ${e.crew.trim()}` : "",
    t.note,
    e.notes.trim(), b.notes.trim(),
    `Open in Darkroom Ledger: ${origin}/bookings/${b.id}`,
  ];
  return { summary, location: e.venue, description: lines.filter(Boolean).join("\n"), date: e.date, startTime: t.start, endTime: t.end, colorKind: "own" };
}

/** Body for events.insert / events.patch. Colour is only sent on create so a colour the owner changed later is kept. */
export function toGoogleBody(d: EventDraft, colorId?: string) {
  const timed = d.startTime !== null;
  return {
    summary: d.summary, location: d.location, description: d.description,
    ...(colorId ? { colorId } : {}),
    start: timed ? { dateTime: `${d.date}T${d.startTime}:00`, timeZone: KL_TZ, date: null } : { date: d.date, dateTime: null, timeZone: null },
    end: timed ? { dateTime: `${d.date}T${d.endTime}:00`, timeZone: KL_TZ, date: null } : { date: addDays(d.date, 1), dateTime: null, timeZone: null },
  };
}

/** What a draft looks like once Google stores it (the comparable fields only). */
export const draftStart = (d: EventDraft) => (d.startTime ? `${d.date}T${d.startTime}` : d.date);
export const draftEnd = (d: EventDraft) => (d.startTime ? `${d.date}T${d.endTime}` : addDays(d.date, 1));

/** "Add to Google Calendar" link that needs no sign-in (no colour: templates cannot carry one). */
export function templateUrl(d: EventDraft): string {
  const fmt = (date: string, time: string) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
  const dates = d.startTime ? `${fmt(d.date, d.startTime)}/${fmt(d.date, d.endTime!)}` : `${d.date.replace(/-/g, "")}/${addDays(d.date, 1).replace(/-/g, "")}`;
  const q = new URLSearchParams({ action: "TEMPLATE", text: d.summary, dates, details: d.description, location: d.location, ctz: KL_TZ });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/* ------------------------------ matching -------------------------------- */

export type MatchClient = { id: number; name: string; name2: string | null; company: string | null; contact_person?: string | null };
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The client whose name, company or contact person appears in the event's title/description (longest match wins). */
export function suggestClient(text: string, clients: MatchClient[]): MatchClient | null {
  const hay = ` ${norm(text)} `;
  let best: { c: MatchClient; len: number } | null = null;
  for (const c of clients) {
    for (const cand of [c.name, c.name2, c.company, c.contact_person]) {
      const n = cand ? norm(cand) : "";
      if (n.length < 3) continue;
      if (hay.includes(` ${n} `) && (!best || n.length > best.len)) best = { c, len: n.length };
    }
  }
  return best?.c ?? null;
}

const STOP = new Set(["the", "and", "shoot", "photo", "photography", "session", "with", "for"]);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t.length >= 3 && !STOP.has(t));

/** Two titles describe the same job: one contains the other, or they share at least half of their (meaningful) words. */
export function similarNames(a: string, b: string): boolean {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(tokens(a)), tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return false;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.min(ta.size, tb.size) >= 0.5;
}

/* ----------------------------- comparison ------------------------------- */

export type LinkSnapshot = { event_start: string | null; location: string; summary: string };
export type Diff = { field: "start" | "location" | "summary"; label: string; was: string; now: string };

/** How a Google event differs from what we last synced (start, location, title). Empty = nothing the app cares about changed. */
export function diffAgainstSnapshot(snap: LinkSnapshot, ev: GEvent): Diff[] {
  const out: Diff[] = [];
  const start = klLocal(ev.start) ?? "";
  if ((snap.event_start ?? "") !== start) out.push({ field: "start", label: "Date / time", was: snap.event_start ?? "", now: start });
  if ((snap.location ?? "") !== (ev.location ?? "")) out.push({ field: "location", label: "Location", was: snap.location ?? "", now: ev.location ?? "" });
  if ((snap.summary ?? "") !== (ev.summary ?? "")) out.push({ field: "summary", label: "Title", was: snap.summary ?? "", now: ev.summary ?? "" });
  return out;
}
