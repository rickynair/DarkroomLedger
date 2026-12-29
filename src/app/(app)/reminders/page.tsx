import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listDocuments } from "@/lib/documents";
import { appOrigin } from "@/lib/google/config";
import { sharePath } from "@/lib/share";
import { rm } from "@/lib/money";
import { buildReminders, getMsgBiz, type Reminder, type ReminderGroup } from "@/lib/reminders";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { fmtDate } from "../invoices/ui";

const GROUPS: { id: ReminderGroup; title: string; hint: string }[] = [
  { id: "overdue", title: "Overdue", hint: "Payments past their due date" },
  { id: "soon", title: "Due in the next 7 days", hint: "A friendly heads-up before the date" },
  { id: "quote", title: "Quotes waiting for a reply", hint: "Sent a few days ago, no answer yet" },
];

export default async function RemindersPage() {
  await requireSession();
  const [invoices, quotes, biz, origin] = await Promise.all([listDocuments({ type: "invoice" }), listDocuments({ type: "quote" }), getMsgBiz(), appOrigin()]);
  const rows = buildReminders(invoices, quotes, biz, undefined, (id) => `${origin}${sharePath(id)}`);

  return (
    <div className="grid gap-4 max-w-3xl">
      <header>
        <h1 className="page-title">Reminders</h1>
        <p className="text-sm text-muted">One tap opens WhatsApp with a friendly message ready to send.</p>
      </header>

      {rows.length === 0 ? (
        <div className="card text-center py-10" data-testid="reminders-empty">
          <p className="font-semibold">You&apos;re all caught up</p>
          <p className="text-sm text-muted mt-1">Nothing overdue, nothing due this week and no quotes waiting.</p>
        </div>
      ) : (
        GROUPS.map((g) => {
          const items = rows.filter((r) => r.group === g.id);
          if (!items.length) return null;
          return (
            <section key={g.id} className="grid gap-2" aria-labelledby={`rem-${g.id}`} data-testid={`reminders-${g.id}`}>
              <div>
                <h2 id={`rem-${g.id}`} className="font-semibold">{g.title} <span className="text-muted font-normal">· {items.length}</span></h2>
                <p className="text-xs text-muted">{g.hint}</p>
              </div>
              <ul className="grid gap-3 md:grid-cols-2">
                {items.map((r) => <Row key={r.key} r={r} />)}
              </ul>
            </section>
          );
        })
      )}

      <Link href="/invoices" className="text-sm text-amber underline min-h-11 inline-flex items-center">Back to invoices</Link>
    </div>
  );
}

function Row({ r }: { r: Reminder }) {
  const href = `/${r.docType === "invoice" ? "invoices" : "quotes"}/${r.documentId}`;
  const tone = r.group === "overdue" ? "text-badtext" : r.group === "soon" ? "text-amber" : "text-muted";
  const action = r.kind === "quote" ? "Follow up on WhatsApp" : "Remind on WhatsApp";
  return (
    <li className="card grid gap-2" data-testid={`reminder-row-${r.key}`}>
      <div className="flex items-start justify-between gap-3">
        <Link href={href} className="font-semibold min-w-0 break-words">{r.clientName || "No client"}</Link>
        <span className="font-semibold shrink-0" data-testid="reminder-amount">{rm(r.amount)}</span>
      </div>
      <div className="text-sm text-muted">
        {r.number}{r.stageLabel ? ` · ${r.stageLabel}` : ""}{r.dueDate ? ` · due ${fmtDate(r.dueDate)}` : ""}
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-sm">
        <span className={tone} data-testid="reminder-days">{r.status}</span>
        {r.reminded && <span className="text-muted" data-testid="reminder-reminded">{r.reminded}</span>}
      </div>
      {r.waHref ? (
        <WhatsAppButton href={r.waHref} label={action} documentId={r.documentId} stageId={r.stageId} className="btn w-full" testid="reminder-wa" />
      ) : r.clientId ? (
        <Link href={`/clients/${r.clientId}`} className="btn btn-ghost w-full" data-testid="reminder-add-phone">
          Add a mobile number
        </Link>
      ) : (
        <p className="text-sm text-muted">No client on this {r.docType}.</p>
      )}
    </li>
  );
}
