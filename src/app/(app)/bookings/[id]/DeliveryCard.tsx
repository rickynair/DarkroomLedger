"use client";
import { useActionState, useState, useTransition } from "react";
import { ALBUM_LABELS, ALBUM_STATUSES, type AlbumStatus } from "@/lib/album";
import { markDeliveredAction, saveDeliveryAction, setAlbumStatusAction, type BookingActionState } from "../actions";

const chip = (on: boolean) =>
  `min-h-11 px-3 inline-flex items-center rounded-full border text-sm whitespace-nowrap ${on ? "border-amber text-amber bg-surface2 font-semibold" : "border-line text-muted"}`;

export function DeliveryCard({
  bookingId, status, hasAlbum, deliveredDate, galleryUrl, albumStatus, albumNotes,
}: {
  bookingId: number; status: string; hasAlbum: boolean; deliveredDate: string; galleryUrl: string; albumStatus: AlbumStatus; albumNotes: string;
}) {
  const [album, setAlbum] = useState<AlbumStatus>(albumStatus);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<BookingActionState>(null);
  const [, start] = useTransition();
  const [saved, save, saving] = useActionState(saveDeliveryAction.bind(null, bookingId), null as BookingActionState);
  const [markState, mark, marking] = useActionState(markDeliveredAction.bind(null, bookingId), null as BookingActionState);
  const delivered = status === "delivered" || status === "closed";

  function pick(s: AlbumStatus) {
    setAlbum(s);
    start(async () => { setMsg(await setAlbumStatusAction(bookingId, s)); });
  }
  async function copy() {
    try { await navigator.clipboard.writeText(galleryUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  }

  return (
    <section className="card grid gap-3" data-testid="delivery-card" aria-labelledby="delivery-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="delivery-h" className="font-semibold">Delivery</h2>
        {!delivered && status !== "cancelled" && (
          <form action={mark}><button type="submit" disabled={marking} className="btn" data-testid="mark-delivered">{marking ? "Working…" : "Mark delivered"}</button></form>
        )}
      </div>
      {(markState?.error || msg?.error) && <p role="alert" className="text-bad text-sm">{markState?.error || msg?.error}</p>}
      {markState?.ok && <p role="status" className="text-ok text-sm" data-testid="delivery-marked">{markState.ok}</p>}

      <form action={save} className="grid gap-3" key={`${deliveredDate}-${galleryUrl}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="del-date" className="label">Delivered on</label>
            <input id="del-date" name="deliveredDate" type="date" defaultValue={deliveredDate} className="input" data-testid="delivered-date" />
          </div>
          <div>
            <label htmlFor="del-url" className="label">Gallery link</label>
            <input id="del-url" name="galleryUrl" type="text" inputMode="url" autoCapitalize="none" defaultValue={galleryUrl} placeholder="https://…" className="input" data-testid="gallery-url" />
          </div>
        </div>
        {galleryUrl && (
          <div className="flex flex-wrap gap-2">
            <a href={galleryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" data-testid="gallery-open">Open gallery</a>
            <button type="button" className="btn btn-ghost" onClick={copy} data-testid="gallery-copy">{copied ? "Copied" : "Copy link"}</button>
          </div>
        )}
        {hasAlbum && (
          <div className="grid gap-2" data-testid="album-stepper">
            <input type="hidden" name="albumStatus" value={album} />
            <div className="label !mb-0">Album</div>
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Album status">
              {ALBUM_STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={album === s} className={chip(album === s)} data-testid={`album-${s}`} onClick={() => pick(s)}>{ALBUM_LABELS[s]}</button>
              ))}
            </div>
            <label htmlFor="del-album-notes" className="label">Album notes</label>
            <textarea id="del-album-notes" name="albumNotes" rows={2} defaultValue={albumNotes} className="textarea" data-testid="album-notes" />
          </div>
        )}
        {!hasAlbum && <input type="hidden" name="albumStatus" value={album} />}
        {saved?.error && <p role="alert" data-testid="delivery-error" className="text-bad text-sm">{saved.error}</p>}
        {saved?.ok && <p role="status" data-testid="delivery-saved" className="text-ok text-sm">{saved.ok}</p>}
        <div><button type="submit" disabled={saving} className="btn btn-ghost" data-testid="delivery-save">{saving ? "Saving…" : "Save delivery details"}</button></div>
      </form>
    </section>
  );
}
