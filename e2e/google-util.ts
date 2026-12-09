/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, type Page } from "@playwright/test";
import { sql } from "./dbx";

/** Helpers for the Google Calendar specs: they steer e2e/fake-google.ts over HTTP (the app talks to it instead of the real Google). */
export const FAKE = `http://localhost:${process.env.FAKE_GOOGLE_PORT ?? Number(process.env.E2E_PORT ?? 3100) + 1}`;
export const REFRESH_SECRET = "fake-refresh-token-SECRET-1234";

async function admin(path: string, body: unknown = {}) {
  const r = await fetch(`${FAKE}/__admin/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}
export const fake = {
  reset: () => admin("reset"),
  config: (c: Record<string, unknown>) => admin("config", c),
  setEvents: (events: unknown[], calendarId = "primary") => admin("events", { calendarId, events }),
  edit: (id: string, patch: unknown, calendarId = "primary") => admin("edit", { calendarId, id, patch }),
  expire: () => admin("expire"),
  clearLog: () => admin("clear-log"),
  state: async () => (await (await fetch(`${FAKE}/__admin/state`)).json()) as {
    log: { method: string; path: string; body?: Record<string, any> }[]; events: Record<string, Record<string, any>[]>; revoked: string[];
  },
  /** Events held by the fake for a calendar (default: the main one). */
  events: async (calendarId = "photographer@example.com") => (await fake.state()).events[calendarId] ?? [],
  writes: async (method: "POST" | "PATCH" | "DELETE") => (await fake.state()).log.filter((l) => l.method === method && l.path.includes("/events")),
};

/** A timed Google event for the fake (Malaysia time). */
export const gev = (o: { id: string; summary: string; date: string; start?: string; end?: string; colorId?: string; location?: string; description?: string; status?: string }) => ({
  id: o.id, summary: o.summary, status: o.status ?? "confirmed", ...(o.colorId ? { colorId: o.colorId } : {}),
  location: o.location ?? "", description: o.description ?? "",
  ...(o.start
    ? { start: { dateTime: `${o.date}T${o.start}:00+08:00`, timeZone: "Asia/Kuala_Lumpur" }, end: { dateTime: `${o.date}T${o.end ?? o.start}:00+08:00`, timeZone: "Asia/Kuala_Lumpur" } }
    : { start: { date: o.date }, end: { date: o.date } }),
});

export async function wipeGoogleRows() {
  await sql("delete from calendar_links");
  await sql("delete from google_connections");
}

/** Press Connect in Settings; the fake consent screen redirects straight back. */
export async function connectGoogle(page: Page) {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("gcal-connect").click();
  await expect(page).toHaveURL(/\/settings\?gcal=connected/);
  await expect(page.getByTestId("gcal-email")).toHaveText("photographer@example.com");
}
