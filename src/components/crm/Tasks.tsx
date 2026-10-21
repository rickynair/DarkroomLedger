import Link from "next/link";
import type { Task } from "@/lib/crm";
import { addTaskAction, completeTaskAction, deleteTaskAction } from "@/app/(app)/crmActions";
import { fmtDate } from "@/app/(app)/invoices/ui";

export function AddTask({ clientId, testid = "task" }: { clientId?: number; testid?: string }) {
  return (
    <form action={addTaskAction} className="grid gap-2 sm:grid-cols-[1fr_auto_auto] items-end" data-testid={`${testid}-form`}>
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      <div>
        <label htmlFor={`${testid}-title`} className="label">New to-do</label>
        <input id={`${testid}-title`} name="title" required maxLength={200} placeholder="e.g. Send the album proof" className="input" data-testid={`${testid}-title`} />
      </div>
      <div>
        <label htmlFor={`${testid}-due`} className="label">Due (optional)</label>
        <input id={`${testid}-due`} name="due" type="date" className="input" data-testid={`${testid}-due`} />
      </div>
      <button className="btn" data-testid={`${testid}-add`}>Add</button>
    </form>
  );
}

export function TaskRows({ tasks, clientId, showClient = true, empty }: { tasks: Task[]; clientId?: number; showClient?: boolean; empty: string }) {
  if (tasks.length === 0) return <p className="text-sm text-muted" data-testid="tasks-empty">{empty}</p>;
  return (
    <ul className="grid gap-1 list-none p-0 m-0" data-testid="task-list">
      {tasks.map((t) => (
        <li key={t.id} className="flex items-center gap-2 min-h-11" data-testid={`task-${t.id}`}>
          <form action={completeTaskAction}>
            <input type="hidden" name="id" value={t.id} />{clientId && <input type="hidden" name="clientId" value={clientId} />}
            <button aria-label={t.doneAt ? `Reopen ${t.title}` : `Done: ${t.title}`} data-testid={`task-done-${t.id}`}
              className={`size-7 rounded-full border-2 grid place-items-center text-xs ${t.doneAt ? "bg-accent-solid border-transparent text-[color:var(--on-accent)]" : "border-muted"}`}>{t.doneAt ? "✓" : ""}</button>
          </form>
          <span className="grid min-w-0 grow">
            <span className={`break-words ${t.doneAt ? "line-through text-muted" : "font-semibold"}`}>{t.title}</span>
            <span className="text-xs text-muted">
              {t.dueDate ? <span className={t.overdue ? "text-badtext" : ""}>{t.overdue ? "Overdue · " : "Due "}{fmtDate(t.dueDate)}</span> : "No date"}
              {showClient && t.clientName && t.clientId ? <> · <Link href={`/clients/${t.clientId}`} className="underline">{t.clientName}</Link></> : null}
            </span>
          </span>
          <form action={deleteTaskAction}>
            <input type="hidden" name="id" value={t.id} />{clientId && <input type="hidden" name="clientId" value={clientId} />}
            <button aria-label={`Delete ${t.title}`} className="min-h-11 min-w-11 text-muted" data-testid={`task-delete-${t.id}`}>✕</button>
          </form>
        </li>
      ))}
    </ul>
  );
}
