import Link from "next/link";
import { rm } from "@/lib/money";
import { MONTHS_SHORT } from "@/lib/earnings";
import { LEAD_SOURCES, clientStats, clientTimeline, getCrm, listNotes, listOpenTasks, listSpecialDates } from "@/lib/crm";
import { MiniMonths } from "@/components/charts/Charts";
import { AddTask, TaskRows } from "./Tasks";
import { addNoteAction, addSpecialDateAction, deleteNoteAction, deleteSpecialDateAction, saveClientProfileAction } from "@/app/(app)/crmActions";
import { fmtDate } from "@/app/(app)/invoices/ui";

const ICON: Record<string, string> = { booking: "📅", invoice: "🧾", quote: "💬", payment: "💰", job: "📷", note: "📝" };

/** Everything about a client in one place: value, tags and source, to-dos, special dates, notes and a timeline. */
export async function ClientCrm({ clientId }: { clientId: number }) {
  const [stats, crm, tasks, dates, notes, timeline] = await Promise.all([
    clientStats(clientId), getCrm(clientId), listOpenTasks(clientId), listSpecialDates(clientId), listNotes(clientId), clientTimeline(clientId),
  ]);
  return (
    <div className="grid gap-4" data-testid="client-crm">
      <section className="card grid gap-3" aria-label="Client value" data-testid="client-value">
        <div className="grid grid-cols-3 gap-3">
          <div><div className="label">Lifetime</div><div className="font-bold break-words" data-testid="client-lifetime">{rm(stats.lifetime)}</div></div>
          <div><div className="label">Jobs</div><div className="font-bold" data-testid="client-jobs">{stats.jobs}</div></div>
          <div><div className="label">Average</div><div className="font-bold break-words">{rm(stats.avg)}</div></div>
        </div>
        {stats.owed > 0 && <p className="text-sm text-amber" data-testid="client-owes">Owes you {rm(stats.owed)}</p>}
        <MiniMonths months={stats.months} labels={MONTHS_SHORT} />
        <p className="text-xs text-muted">Money received per month, last 12 months{stats.since ? ` · client since ${fmtDate(stats.since)}` : ""}</p>
      </section>

      <section className="card" aria-label="Tags and source">
        <form action={saveClientProfileAction} className="grid gap-3" data-testid="client-profile-form">
          <input type="hidden" name="clientId" value={clientId} />
          <div>
            <label htmlFor="crm-source" className="label">How did they find you?</label>
            <input id="crm-source" name="leadSource" list="lead-sources" defaultValue={crm.leadSource} maxLength={60} className="input" data-testid="client-lead-source" placeholder="Referral, Instagram…" />
            <datalist id="lead-sources">{LEAD_SOURCES.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div>
            <label htmlFor="crm-tags" className="label">Tags (comma separated)</label>
            <input id="crm-tags" name="tags" defaultValue={crm.tags.join(", ")} className="input" data-testid="client-tags" placeholder="wedding, vip, repeat" />
          </div>
          <button className="btn btn-ghost w-fit" data-testid="client-profile-save">Save</button>
        </form>
      </section>

      <section className="card grid gap-3" aria-label="To-dos" data-testid="client-tasks">
        <h2 className="font-semibold">To-do for this client</h2>
        <TaskRows tasks={tasks} clientId={clientId} showClient={false} empty="Nothing to do for this client." />
        <AddTask clientId={clientId} testid="client-task" />
      </section>

      <section className="card grid gap-3" aria-label="Special dates" data-testid="client-dates">
        <h2 className="font-semibold">Special dates</h2>
        {dates.length === 0 ? <p className="text-sm text-muted">Birthdays and anniversaries you want to remember.</p> : (
          <ul className="grid gap-1 list-none p-0 m-0">
            {dates.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 min-h-11 text-sm" data-testid={`date-${s.id}`}>
                <span>{s.label} · {fmtDate(s.next)}{s.year ? ` (since ${s.year})` : ""}</span>
                <form action={deleteSpecialDateAction}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="clientId" value={clientId} />
                  <button aria-label={`Remove ${s.label}`} className="min-h-11 min-w-11 text-muted">✕</button></form>
              </li>
            ))}
          </ul>
        )}
        <form action={addSpecialDateAction} className="grid gap-2 sm:grid-cols-[1fr_auto_auto] items-end">
          <input type="hidden" name="clientId" value={clientId} />
          <div><label htmlFor="sd-label" className="label">What</label><input id="sd-label" name="label" required maxLength={80} placeholder="Wedding anniversary" className="input" data-testid="date-label" /></div>
          <div><label htmlFor="sd-date" className="label">Date</label><input id="sd-date" name="date" type="date" required className="input" data-testid="date-value" /></div>
          <button className="btn btn-ghost" data-testid="date-add">Add</button>
          <label className="flex items-center gap-2 text-xs text-muted sm:col-span-3"><input type="checkbox" name="keepYear" className="size-4" /> Remember the year too (shows &ldquo;since&rdquo;)</label>
        </form>
      </section>

      <section className="card grid gap-3" aria-label="Notes" data-testid="client-notes">
        <h2 className="font-semibold">Notes</h2>
        <form action={addNoteAction} className="grid gap-2">
          <input type="hidden" name="clientId" value={clientId} />
          <label htmlFor="note-body" className="sr-only">New note</label>
          <textarea id="note-body" name="body" required rows={2} maxLength={2000} className="textarea" placeholder="e.g. Prefers evening shoots, likes candid shots" data-testid="note-body" />
          <button className="btn btn-ghost w-fit" data-testid="note-add">Add note</button>
        </form>
        {notes.length > 0 && (
          <ul className="grid gap-2 list-none p-0 m-0">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-2 text-sm" data-testid={`note-${n.id}`}>
                <span className="grid"><span className="whitespace-pre-wrap break-words">{n.body}</span><span className="text-xs text-muted">{fmtDate(n.created_at.toISOString().slice(0, 10))}</span></span>
                <form action={deleteNoteAction}><input type="hidden" name="id" value={n.id} /><input type="hidden" name="clientId" value={clientId} />
                  <button aria-label="Delete note" className="min-h-11 min-w-11 text-muted">✕</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid gap-2" aria-label="Timeline" data-testid="client-timeline">
        <h2 className="font-semibold">Timeline</h2>
        {timeline.length === 0 ? <p className="text-sm text-muted">Nothing yet. Bookings, invoices, payments and notes will show up here.</p> : (
          <ol className="grid gap-1 list-none p-0 m-0">
            {timeline.map((t, i) => {
              const body = (
                <span className="flex gap-3 min-h-11 items-center">
                  <span aria-hidden="true">{ICON[t.kind]}</span>
                  <span className="grid min-w-0"><span className="font-semibold truncate">{t.title}</span><span className="text-xs text-muted">{fmtDate(t.date)} · {t.detail}</span></span>
                </span>
              );
              return <li key={i} data-testid={`tl-${t.kind}`}>{t.href ? <Link href={t.href}>{body}</Link> : body}</li>;
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
