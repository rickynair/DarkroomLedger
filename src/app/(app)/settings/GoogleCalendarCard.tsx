import Link from "next/link";
import { getConnection } from "@/lib/google/client";
import { googleConfigured } from "@/lib/google/config";
import { listCalendars, type CalendarInfo } from "@/lib/google/calendar";
import { GoogleSettingsForm } from "./GoogleSettingsForm";

const FLASH: Record<string, [string, boolean]> = {
  connected: ["Google Calendar is connected.", true],
  denied: ["Google Calendar was not connected: you did not allow access.", false],
  state: ["That sign-in link expired or did not come from this page. Please press Connect again.", false],
  norefresh: ["Google did not send a long-lived sign-in. Connect again and allow access when asked.", false],
  error: ["Could not connect Google Calendar. Please try again.", false],
  unconfigured: ["Google Calendar is not set up on this site.", false],
};

/** Settings -> Google Calendar. Hidden (apart from one quiet line) when the site has no Google OAuth client. */
export async function GoogleCalendarCard({ flash }: { flash?: string }) {
  if (!googleConfigured()) return <p className="text-xs text-muted px-1" data-testid="gcal-unconfigured">Google Calendar sync isn&apos;t set up on this site.</p>;
  const conn = await getConnection();
  const f = flash ? FLASH[flash] : undefined;
  let calendars: CalendarInfo[] | null = null;
  let calError = "";
  if (conn && !conn.needsReconnect) {
    try { calendars = await listCalendars(conn.userId); } catch (e) { calError = (e as Error).message; }
  }
  return (
    <section className="card grid gap-3" aria-labelledby="set-gcal" data-testid="gcal-card">
      <h2 id="set-gcal" className="font-semibold">Google Calendar</h2>
      {f && <p role={f[1] ? "status" : "alert"} className={`text-sm ${f[1] ? "text-ok" : "text-badtext"}`} data-testid="gcal-flash">{f[0]}</p>}
      {!conn ? (
        <div className="grid gap-3" data-testid="gcal-not-connected">
          <p className="text-sm text-muted">Connect your Google account to see your calendar entries here (Banana = freelance shoot, Tomato = your own project) and to put jobs and bookings on your calendar.</p>
          <a href="/api/google/start" className="btn w-full sm:w-fit" data-testid="gcal-connect">Connect Google Calendar</a>
        </div>
      ) : (
        <GoogleSettingsForm
          email={conn.email} needsReconnect={conn.needsReconnect} lastError={conn.lastError}
          lastSync={conn.lastSyncAt ? conn.lastSyncAt.toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null}
          calendars={calendars} calError={calError} watched={conn.watched} writeCalendarId={conn.writeCalendarId}
          colourMap={conn.colourMap} pushEnabled={conn.pushEnabled} lookbackDays={conn.lookbackDays}
        />
      )}
      {conn && <Link href="/calendar" className="btn btn-ghost justify-start" data-testid="gcal-inbox">Open calendar inbox</Link>}
    </section>
  );
}
