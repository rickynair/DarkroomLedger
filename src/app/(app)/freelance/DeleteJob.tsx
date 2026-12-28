"use client";
import { deleteGig } from "../gigs/actions";

export function DeleteJob({ id, name, invoice, calendar }: { id: number; name: string; invoice?: string; calendar: boolean }) {
  return (
    <form action={deleteGig} className="grid gap-1 border-t border-line pt-4"
      onSubmit={(e) => { if (!confirm(`Delete "${name}"? This can't be undone.${invoice ? ` Invoice ${invoice} is kept.` : ""}`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      {calendar && (
        <label className="flex items-center gap-3 min-h-11 text-sm">
          <input type="checkbox" name="delete_calendar" className="size-5 accent-[var(--accent)]" data-testid="detail-delete-calendar" />
          <span>Also delete its Google Calendar entry</span>
        </label>
      )}
      <button className="btn btn-danger w-full sm:w-fit" data-testid="detail-delete">Delete job</button>
    </form>
  );
}
