import { requireSession } from "@/lib/auth";
import { listDoneTasks, listOpenTasks, listSpecialDates } from "@/lib/crm";
import { AddTask, TaskRows } from "@/components/crm/Tasks";
import { fmtDate } from "../invoices/ui";
import Link from "next/link";

export default async function TasksPage() {
  await requireSession();
  const [open, done, dates] = await Promise.all([listOpenTasks(), listDoneTasks(), listSpecialDates(undefined, 60)]);
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">To do</h1>
      <section className="card"><AddTask /></section>
      <section className="card grid gap-2" aria-label="Open tasks" data-testid="tasks-open">
        <TaskRows tasks={open} empty="Nothing to do. Add a reminder above." />
      </section>
      {dates.length > 0 && (
        <section className="card grid gap-2" aria-label="Coming up" data-testid="tasks-dates">
          <h2 className="font-semibold">Coming up (next 60 days)</h2>
          <ul className="grid gap-1 list-none p-0 m-0">
            {dates.map((s) => (
              <li key={s.id} className="flex justify-between gap-3 text-sm min-h-11 items-center">
                <Link href={`/clients/${s.clientId}`} className="underline min-w-0 truncate">{s.clientName} · {s.label}</Link>
                <span className="text-muted shrink-0">{s.inDays === 0 ? "Today" : fmtDate(s.next)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {done.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer min-h-11 flex items-center text-muted">Recently done ({done.length})</summary>
          <TaskRows tasks={done} empty="" />
        </details>
      )}
    </div>
  );
}
