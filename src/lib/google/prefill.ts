import { query } from "../db";
import { activeConnection } from "./client";
import { getEvent } from "./calendar";
import { ampmOf, eventWhen, suggestClient, type MatchClient } from "./events";

/** Google descriptions can contain simple HTML; the forms want plain text. */
export function plainText(s: string): string {
  return s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n").trim();
}

type Base = { calLink: { cal: string; ev: string }; clientId: number | null };
export type GigPrefill = Base & { fields: { name: string; shoot_date: string; shoot_time: "" | "AM" | "PM"; start_time: string; end_time: string; location: string; notes: string; payment_amount?: string; shooter_role?: "Main" | "2nd Shooter" }; copiedFromLast?: boolean };
export type BookingPrefill = Base & { title: string; event: { label: string; eventDate: string; startTime: string; endTime: string; venue: string }; notes: string };

async function load(cal: string, ev: string, kind: "freelance" | "own") {
  const c = await activeConnection();
  if (!c) return { ok: false, error: "Google Calendar is not connected, so the entry could not be read." } as const;
  const event = await getEvent(c.userId, cal, ev).catch(() => null);
  const when = event && eventWhen(event);
  if (!event || !when) return { ok: false, error: "Could not read that calendar entry. It may have been deleted or moved." } as const;
  const title = (event.summary ?? "").trim();
  const text = `${title} ${event.description ?? ""}`;
  const clients = await query<MatchClient>("select id, name, name2, company, contact_person from clients where kind = $1", [kind]);
  return { ok: true, event, when, title, desc: plainText(event.description ?? "").slice(0, 3900), clientId: suggestClient(text, clients)?.id ?? null } as const;
}

export async function gigPrefillFromEvent(cal: string, ev: string): Promise<GigPrefill | { error: string }> {
  const r = await load(cal, ev, "freelance");
  if (!r.ok) return { error: r.error };
  // A repeat client usually pays the same rate in the same role, so start from their last job.
  const last = r.clientId ? (await query<{ payment_amount: string; shooter_role: "Main" | "2nd Shooter" }>(
    "select payment_amount::text, shooter_role from freelance_gigs where client_id = $1 and payment_amount > 0 order by shoot_date desc nulls last, id desc limit 1", [r.clientId]))[0] : undefined;
  return {
    calLink: { cal, ev }, clientId: r.clientId, copiedFromLast: !!last,
    fields: {
      ...(last ? { payment_amount: Number(last.payment_amount).toFixed(2), shooter_role: last.shooter_role } : {}),
      name: r.title.slice(0, 200), shoot_date: r.when.date, shoot_time: r.when.allDay ? "" : ampmOf(r.when.startTime),
      start_time: r.when.startTime ?? "", end_time: r.when.endTime ?? "", location: (r.event.location ?? "").slice(0, 300), notes: r.desc,
    },
  };
}

export async function bookingPrefillFromEvent(cal: string, ev: string): Promise<BookingPrefill | { error: string }> {
  const r = await load(cal, ev, "own");
  if (!r.ok) return { error: r.error };
  return {
    calLink: { cal, ev }, clientId: r.clientId, title: r.title.slice(0, 200), notes: r.desc,
    event: { label: r.title.slice(0, 120), eventDate: r.when.date, startTime: r.when.startTime ?? "", endTime: r.when.endTime ?? "", venue: (r.event.location ?? "").slice(0, 300) },
  };
}
