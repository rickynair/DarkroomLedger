"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { disconnect, getConnection } from "@/lib/google/client";
import { GOOGLE_COLOURS, type ColourMap } from "@/lib/google/colours";

export type GoogleSettingsState = { ok?: string; error?: string } | null;

const Schema = z.object({
  watched: z.array(z.string().trim().min(1).max(300)).max(30),
  write_calendar: z.string().trim().min(1).max(300).default("primary"),
  lookback: z.coerce.number().int().min(0, "Look back must be 0 or more days").max(365, "Look back can be at most 365 days"),
});

export async function saveGoogleSettings(_prev: GoogleSettingsState, fd: FormData): Promise<GoogleSettingsState> {
  const s = await requireSession();
  const conn = await getConnection(s.userId);
  if (!conn) return { error: "Google Calendar is not connected." };
  const p = Schema.safeParse({ watched: fd.getAll("watched").map(String), write_calendar: fd.get("write_calendar") ?? "primary", lookback: fd.get("lookback_days") ?? 0 });
  if (!p.success) return { error: p.error.issues[0].message };
  const map: ColourMap = {};
  for (const c of GOOGLE_COLOURS) {
    const v = fd.get(`colour_${c.id}`);
    if (v === "freelance" || v === "own") map[c.id] = v;
  }
  const watched = p.data.watched.length ? p.data.watched : ["primary"];
  await query(
    `update google_connections set watched_calendars = $2::jsonb, write_calendar_id = $3, colour_map = $4::jsonb, push_enabled = $5, lookback_days = $6, inbox_checked_at = null where user_id = $1`,
    [s.userId, JSON.stringify(watched), p.data.write_calendar, JSON.stringify(map), fd.get("push_enabled") === "on", p.data.lookback]);
  revalidatePath("/settings"); revalidatePath("/calendar"); revalidatePath("/");
  return { ok: "Saved." };
}

export async function disconnectGoogle(_prev: GoogleSettingsState): Promise<GoogleSettingsState> {
  const s = await requireSession();
  await disconnect(s.userId);
  revalidatePath("/settings"); revalidatePath("/calendar"); revalidatePath("/");
  return { ok: "Disconnected." };
}
