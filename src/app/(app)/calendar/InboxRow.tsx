"use client";
import Link from "next/link";
import { useState } from "react";
import { ActionButton } from "../invoices/ActionButton";
import { fmtDate } from "../invoices/ui";
import { GOOGLE_COLOURS } from "@/lib/google/colours";
import type { InboxItem } from "@/lib/google/inbox";
import { ignoreEvent, linkExisting } from "./actions";

const TYPE = { freelance: "Freelance", own: "Own project" } as const;

export function InboxRow({ item }: { item: InboxItem }) {
  // "Wrong type" flips this one entry between a freelance job and your own project (the form it opens, and the client suggested).
  const [kind, setKind] = useState(item.kind);
  const suggestion = kind === "freelance" ? item.suggestFreelance : item.suggestOwn;
  const q = new URLSearchParams({ cal: item.calendarId, ev: item.eventId });
  const addHref = `${kind === "freelance" ? "/gigs/new" : "/bookings/new"}?${q}`;
  const hex = GOOGLE_COLOURS.find((c) => c.id === item.colorId)?.hex;
  const when = item.allDay ? "All day" : `${item.startTime}${item.endTime ? `–${item.endTime}` : ""}`;
  const dup = item.duplicates[0];
  return (
    <li className="card grid gap-2 min-w-0" data-testid={`inbox-row-${item.eventId}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold break-words" data-testid="inbox-title">{item.title}</p>
          <p className="text-sm text-muted" data-testid="inbox-when">{fmtDate(item.date)} · {when}</p>
          {item.location && <p className="text-sm text-muted break-words" data-testid="inbox-location">{item.location}</p>}
        </div>
        <span className="badge shrink-0 inline-flex items-center gap-1.5" data-testid="inbox-chip" data-kind={kind} title={`Google colour: ${item.colourName}`}>
          {hex && <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ background: hex }} />}
          {TYPE[kind]}
        </span>
      </div>

      <p className="text-sm" data-testid="inbox-suggest">
        <span className="text-muted">Client: </span>
        {suggestion ? <span className="font-medium" data-testid="inbox-suggest-name">{suggestion.label}</span> : <span className="text-muted">No match</span>}
      </p>

      {dup && (
        <div className="grid gap-2 rounded-lg border border-amber p-3 text-sm" data-testid="inbox-dup">
          <p><span className="font-semibold text-amber">Looks already added</span>: {dup.kind === "gig" ? "job" : "booking"} &ldquo;{dup.name}&rdquo; on {fmtDate(dup.date)}.</p>
          <ActionButton action={linkExisting.bind(null, item.calendarId, item.eventId, dup.kind, dup.id)} label="Link existing" testid="inbox-link-existing" className="btn w-full sm:w-fit" />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-start">
        <Link href={addHref} className={`btn ${dup ? "btn-ghost" : ""} w-full sm:w-auto`} data-testid="inbox-add">{dup ? "Add anyway" : "Add"}</Link>
        <button type="button" className="btn btn-ghost w-full sm:w-auto" data-testid="inbox-wrong-type" onClick={() => setKind(kind === "freelance" ? "own" : "freelance")}>
          Wrong type
        </button>
        <ActionButton action={ignoreEvent.bind(null, item.calendarId, item.eventId)} label="Ignore" testid="inbox-ignore" className="btn btn-ghost w-full sm:w-auto col-span-2" />
      </div>
    </li>
  );
}
