import { fmtDate } from "../invoices/ui";
import { ActionButton } from "../invoices/ActionButton";
import type { Diff } from "@/lib/google/events";
import type { LinkRow } from "@/lib/google/sync";
import { keepAsIs, updateAppFromCalendar, updateCalendarFromApp } from "./actions";

/** "2026-10-12T09:00" -> "12 Oct 2026, 09:00"; "2026-10-12" -> "12 Oct 2026". */
export function fmtLocal(v: string | null | undefined) {
  if (!v) return "none";
  return v.includes("T") ? `${fmtDate(v.slice(0, 10))}, ${v.slice(11, 16)}` : fmtDate(v);
}

/** "Calendar changed": what differs and the three explicit choices. Nothing here ever happens silently. */
export function ChangePanel({ link, diffs, kind, id, name }: { link: LinkRow; diffs: Diff[]; kind: "gig" | "booking"; id: number; name?: string }) {
  return (
    <div className="card grid gap-2 border-amber" data-testid={`cal-changed-${link.id}`} role="group" aria-label="Calendar changed">
      <p className="font-semibold text-amber">Calendar changed{name ? `: ${name}` : ""}</p>
      <ul className="text-sm grid gap-1">
        {diffs.map((d) => (
          <li key={d.field}>
            <span className="text-muted">{d.label}:</span>{" "}
            <span>{d.field === "start" ? fmtLocal(d.was) : d.was || "none"}</span> <span aria-hidden="true">&rarr;</span>{" "}
            <span className="font-medium" data-testid={`cal-changed-${link.id}-${d.field}`}>{d.field === "start" ? fmtLocal(d.now) : d.now || "none"}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <ActionButton action={updateAppFromCalendar.bind(null, link.id, kind, id)} label="Update the app" testid={`cal-update-app-${link.id}`} className="btn w-full sm:w-auto" />
        <ActionButton action={updateCalendarFromApp.bind(null, kind, id)} label="Update the calendar" testid={`cal-update-cal-${link.id}`} className="btn btn-ghost w-full sm:w-auto" />
        <ActionButton action={keepAsIs.bind(null, link.id, kind, id)} label="Keep as it is" testid={`cal-keep-${link.id}`} className="btn btn-ghost w-full sm:w-auto" />
      </div>
    </div>
  );
}
