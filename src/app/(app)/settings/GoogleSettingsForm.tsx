"use client";
import { useActionState } from "react";
import { ActionButton } from "../invoices/ActionButton";
import { disconnectGoogle, saveGoogleSettings, type GoogleSettingsState } from "./google-actions";
import { GOOGLE_COLOURS, type ColourMap } from "@/lib/google/colours";
import type { CalendarInfo } from "@/lib/google/calendar";

export function GoogleSettingsForm(p: {
  email: string; needsReconnect: boolean; lastError: string | null; lastSync: string | null;
  calendars: CalendarInfo[] | null; calError: string; watched: string[]; writeCalendarId: string;
  colourMap: ColourMap; pushEnabled: boolean; lookbackDays: number;
}) {
  const [state, action, pending] = useActionState<GoogleSettingsState, FormData>(saveGoogleSettings, null);
  const cals = p.calendars;
  return (
    <div className="grid gap-4">
      <p className="text-sm">Connected as <span className="font-medium break-all" data-testid="gcal-email">{p.email}</span></p>
      {p.needsReconnect && (
        <div role="alert" className="grid gap-2 rounded-lg border border-bad p-3 text-sm" data-testid="gcal-reconnect">
          <p className="text-badtext font-semibold">Google Calendar needs to be connected again.</p>
          <p className="text-muted">Google no longer accepts the saved sign-in (it may have been revoked or expired). Your jobs and bookings are safe.</p>
          <a href="/api/google/start" className="btn w-full sm:w-fit" data-testid="gcal-reconnect-btn">Reconnect Google Calendar</a>
        </div>
      )}
      {!p.needsReconnect && p.lastError && <p className="text-sm text-badtext" role="alert" data-testid="gcal-last-error">Last problem: {p.lastError}</p>}

      <form action={action} className="grid gap-4">
        <fieldset className="grid gap-1">
          <legend className="label">Calendars to watch</legend>
          {cals ? cals.map((c) => (
            <label key={c.id} className="flex items-center gap-3 min-h-11">
              <input type="checkbox" name="watched" value={c.id} defaultChecked={p.watched.includes(c.id)} className="size-5 accent-[var(--accent)]" data-testid={`gcal-watch-${c.primary ? "primary" : c.id}`} />
              <span className="min-w-0 break-words">{c.name}{c.primary ? " (main)" : ""}</span>
            </label>
          )) : (
            <>
              <p className="text-sm text-muted" data-testid="gcal-cal-error">{p.needsReconnect ? "Reconnect to load your calendars." : `Could not load your calendars${p.calError ? `: ${p.calError}` : "."}`}</p>
              {p.watched.map((w) => <input key={w} type="hidden" name="watched" value={w} />)}
            </>
          )}
        </fieldset>

        <div>
          <label className="label" htmlFor="gcal-write">Create new entries in</label>
          <select id="gcal-write" name="write_calendar" className="select" defaultValue={p.writeCalendarId} data-testid="gcal-write">
            {(cals ?? []).filter((c) => c.writable).map((c) => <option key={c.id} value={c.id}>{c.name}{c.primary ? " (main)" : ""}</option>)}
            {(!cals || !cals.some((c) => c.id === p.writeCalendarId && c.writable)) && <option value={p.writeCalendarId}>{p.writeCalendarId === "primary" ? "Main calendar" : p.writeCalendarId}</option>}
          </select>
        </div>

        <fieldset className="grid gap-1">
          <legend className="label">Colours</legend>
          <p className="text-xs text-muted">What each Google colour means. Entries in the calendar&apos;s default colour are left alone.</p>
          <div className="grid gap-1">
            {GOOGLE_COLOURS.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 min-h-11">
                <label htmlFor={`gcal-colour-${c.id}`} className="flex items-center gap-2 min-w-0">
                  <span aria-hidden="true" className="inline-block size-3.5 rounded-full shrink-0" style={{ background: c.hex }} />
                  <span>{c.name}</span>
                </label>
                <select id={`gcal-colour-${c.id}`} name={`colour_${c.id}`} className="select !w-40" defaultValue={p.colourMap[c.id] ?? "ignore"} data-testid={`gcal-colour-${c.id}`}>
                  <option value="freelance">Freelance</option>
                  <option value="own">Own project</option>
                  <option value="ignore">Ignore</option>
                </select>
              </div>
            ))}
          </div>
        </fieldset>

        <label className="flex items-start gap-3 min-h-11">
          <input type="checkbox" name="push_enabled" defaultChecked={p.pushEnabled} className="size-5 mt-0.5 accent-[var(--accent)]" data-testid="gcal-push" />
          <span>Create Google Calendar entries from the app<span className="block text-xs text-muted">When you save a freelance job or a booking, its calendar entry is added or updated.</span></span>
        </label>

        <div>
          <label className="label" htmlFor="gcal-lookback">Look back (days)</label>
          <input id="gcal-lookback" name="lookback_days" type="number" inputMode="numeric" min={0} max={365} className="input !w-32" defaultValue={p.lookbackDays} data-testid="gcal-lookback" />
          <p className="text-xs text-muted mt-1">0 = only entries from today onwards. Up to 365 to also pick up past shoots.</p>
        </div>

        {state?.error && <p role="alert" className="text-badtext text-sm" data-testid="gcal-save-error">{state.error}</p>}
        {state?.ok && <p role="status" className="text-ok text-sm" data-testid="gcal-save-ok">{state.ok}</p>}
        <button className="btn w-full sm:w-fit" disabled={pending} data-testid="gcal-save">{pending ? "Saving..." : "Save Google Calendar settings"}</button>
      </form>

      <p className="text-sm text-muted" data-testid="gcal-last-sync">Last synced: {p.lastSync ?? "not yet"}</p>
      <ActionButton action={disconnectGoogle} label="Disconnect Google Calendar" testid="gcal-disconnect" className="btn btn-ghost text-badtext w-full sm:w-fit"
        confirmText="Disconnect Google Calendar? Your jobs, bookings and existing calendar entries are not changed." />
    </div>
  );
}
