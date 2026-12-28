"use client";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { ALBUM_LABELS, ALBUM_STATUSES, type AlbumStatus } from "@/lib/album";
import { saveFollowUpAction, setAlbumStatusAction } from "../../bookings/actions";

export function AlbumStepper({ bookingId, status }: { bookingId: number; status: AlbumStatus }) {
  const [album, setAlbum] = useState(status);
  const [error, setError] = useState("");
  const [, start] = useTransition();
  const pick = (s: AlbumStatus) => {
    const before = album;
    setAlbum(s); setError("");
    start(async () => {
      try {
        const r = await setAlbumStatusAction(bookingId, s);
        if (r?.error) { setAlbum(before); setError(r.error); }
      } catch { setAlbum(before); setError("Couldn't save the album status. Try again."); }
    });
  };
  return (
    <div className="grid gap-2" data-testid="album-stepper">
      <div className="label !mb-0">Album</div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Album status">
        {ALBUM_STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={album === s} data-testid={`album-${s}`} onClick={() => pick(s)}
            className={`min-h-11 px-3 inline-flex items-center gap-1.5 rounded-full border text-sm whitespace-nowrap ${album === s ? "border-amber text-amber bg-surface2 font-semibold" : "border-line text-muted"}`}>
            {album === s && <Icon d="M4 12l5 5L20 6" size={16} />}{ALBUM_LABELS[s]}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-badtext text-sm">{error}</p>}
    </div>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return <button type="button" className="btn btn-ghost" onClick={copy} data-testid="gallery-copy">{copied ? "Copied" : "Copy link"}</button>;
}

/** The enquiry's follow-up date, edited in place. */
export function FollowUpDate({ bookingId, value }: { bookingId: number; value: string }) {
  const [date, setDate] = useState(value);
  const [msg, setMsg] = useState<{ error?: string; ok?: boolean }>({});
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-1" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        try {
          const r = await saveFollowUpAction(bookingId, date);
          setMsg(r.error ? { error: r.error } : { ok: true });
        } catch { setMsg({ error: "Couldn't save the date. Try again." }); }
      });
    }}>
      <label htmlFor="booking-follow-up" className="label !mb-0">Follow up on</label>
      <div className="flex gap-2">
        <input id="booking-follow-up" data-testid="booking-follow-up" type="date" className="input min-w-0 grow" value={date} onChange={(e) => { setDate(e.target.value); setMsg({}); }} />
        <button type="submit" className="btn btn-ghost" disabled={pending} data-testid="followup-save">{pending ? "Saving…" : "Save date"}</button>
      </div>
      {msg.ok && <p role="status" className="text-ok text-sm">Saved.</p>}
      {msg.error && <p role="alert" className="text-badtext text-sm">{msg.error}</p>}
    </form>
  );
}
