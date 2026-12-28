"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon, ICON } from "@/components/icons";
import { useToast } from "@/components/ui/Toast";
import { cancelBookingAction, deleteBookingAction, duplicateBookingAction, restoreStageAction } from "../../bookings/actions";

const ITEM = "w-full min-h-11 px-3 flex items-center text-left text-sm rounded-lg hover:bg-surface2 whitespace-nowrap";

/** Rare actions for one job. Arrow keys move, Esc closes and returns to the button. */
export function JobMenu({ bookingId, title, cancelled, inCalendar }: { bookingId: number; title: string; cancelled: boolean; inCalendar: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () => [...(box.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const close = () => { setOpen(false); button.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); return close(); }
    if (e.key === "Tab") return setOpen(false);
    const all = items(), i = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? -1 : null;
    if (to === null) return;
    e.preventDefault();
    all.at(to % all.length)?.focus();
  };
  const run = (fn: () => Promise<void>) => { close(); start(fn); };
  const failed = () => toast({ message: "Couldn't do that. Check your connection and try again.", tone: "bad" });

  const duplicate = () => run(async () => {
    const r = await duplicateBookingAction(bookingId);
    if (r?.error) toast({ message: r.error, tone: "bad" });
  });
  const cancel = () => run(async () => {
    try {
      const r = await cancelBookingAction(bookingId);
      if (!r.prev) return toast({ message: r.error ?? "Couldn't cancel the job.", tone: "bad" });
      const prev = r.prev;
      toast({ message: "Job cancelled", undo: () => restoreStageAction(bookingId, prev) });
    } catch { failed(); }
  });
  const remove = () => {
    if (!confirm(`Delete this booking “${title}”? Linked quotes and invoices are kept.${inCalendar ? " Its Google Calendar entries stay (use Remove from Google Calendar first if you want them gone)." : ""}`)) return close();
    run(async () => { await deleteBookingAction(bookingId); });
  };

  return (
    <div ref={box} className="relative shrink-0" onKeyDown={onKey}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label="More actions for this job" data-testid="booking-menu" disabled={pending}
        onClick={() => setOpen((o) => !o)} className="btn btn-ghost !px-0 min-w-11"><Icon d={ICON.more} /></button>
      {open && (
        <div role="menu" aria-label="Job actions" className="absolute right-0 top-full mt-1 z-10 min-w-48 p-1 rounded-[.6rem] border border-line bg-surface shadow-lg grid">
          <Link role="menuitem" href={`/bookings/${bookingId}/edit`} data-testid="booking-edit" className={ITEM}>Edit all details</Link>
          <button type="button" role="menuitem" className={ITEM} data-testid="booking-duplicate" onClick={duplicate}>Duplicate</button>
          {!cancelled && <button type="button" role="menuitem" className={ITEM} data-testid="booking-cancel" onClick={cancel}>Cancel job</button>}
          <button type="button" role="menuitem" className={`${ITEM} text-badtext`} data-testid="booking-delete" onClick={remove}>Delete</button>
        </div>
      )}
    </div>
  );
}
