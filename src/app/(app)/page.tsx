import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { listDocuments } from "@/lib/documents";
import { rm } from "@/lib/money";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { outstandingTotal, paidThisMonth, upcomingEvents } from "@/components/dashboard/data";

type SP = Promise<{ category?: string; status?: string }>;
const STATUSES = ["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Void"];

const fmtDate = (d: string | null) => {
  if (!d) return "-";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return `${day} ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m - 1]} ${y}`;
};
const t12 = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  await requireSession();
  const sp = await searchParams;
  const categoryId = Number(sp.category) || null;
  const status = STATUSES.includes(sp.status ?? "") ? sp.status! : "";
  const [cats, outstanding, paidMonth, events, invoices] = await Promise.all([
    listCategories(),
    outstandingTotal(),
    paidThisMonth(),
    upcomingEvents(),
    listDocuments({ type: "invoice", categoryId, status: status || null }),
  ]);
  const filtered = !!(categoryId || status);

  return (
    <div className="grid grid-cols-1 gap-6 min-w-0">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="page-title">Dashboard</h1>
        <div className="flex gap-2">
          <Link href="/invoices/new" className="btn" data-testid="new-invoice">New invoice</Link>
          <Link href="/quotes/new" className="btn btn-ghost" data-testid="new-quote">New quote</Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3" aria-label="Summary">
        <div className="card">
          <div className="label">Outstanding</div>
          <div className="text-xl font-bold text-amber break-words" data-testid="stat-outstanding">{rm(outstanding)}</div>
          <div className="text-xs text-muted mt-1">Unpaid on sent invoices</div>
        </div>
        <div className="card">
          <div className="label">Paid this month</div>
          <div className="text-xl font-bold text-ok break-words" data-testid="stat-paid-month">{rm(paidMonth)}</div>
          <div className="text-xs text-muted mt-1">Payments received</div>
        </div>
      </section>

      <section aria-labelledby="up-h" className="grid grid-cols-1 gap-3">
        <h2 id="up-h" className="font-semibold">Upcoming events</h2>
        {events.length === 0 ? (
          <p className="card text-sm text-muted">No upcoming events. Add event dates to an invoice or quote and they will appear here.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {events.map((e) => (
              <li key={e.id} className="min-w-0">
                <Link href={`/${e.doc_type === "quote" ? "quotes" : "invoices"}/${e.document_id}`}
                  className="card block hover:bg-surface2 min-h-11 break-words" data-testid={`upcoming-event-${e.id}`}>
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold text-amber">{fmtDate(e.event_date)}</span>
                    <span className="text-xs text-muted shrink-0">{e.number}</span>
                  </div>
                  <div className="text-sm">{e.client ?? "No client"}{e.label ? ` - ${e.label}` : ""}</div>
                  <div className="text-xs text-muted">
                    {[e.start_time && `${t12(e.start_time)}${e.end_time ? ` - ${t12(e.end_time)}` : ""}`, e.venue].filter(Boolean).join(" | ") || "No venue or time"}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="inv-h" className="grid grid-cols-1 gap-3">
        <h2 id="inv-h" className="font-semibold">Invoices</h2>
        <form key={`${categoryId ?? ""}|${status}`} method="get" className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto_auto] items-end">
          <div>
            <label className="label" htmlFor="f-cat">Category</label>
            <select id="f-cat" name="category" className="select" defaultValue={categoryId ?? ""} data-testid="filter-category">
              <option value="">All categories</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-status">Status</label>
            <select id="f-status" name="status" className="select" defaultValue={status} data-testid="filter-status">
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <button className="btn btn-ghost" data-testid="filter-apply">Apply</button>
          {filtered && <Link href="/" className="btn btn-ghost" data-testid="filter-clear">Clear</Link>}
        </form>

        {invoices.length === 0 ? (
          <div className="card text-sm text-muted grid gap-3 justify-items-start">
            <p>{filtered ? "No invoices match these filters." : "No invoices yet. Create your first invoice to start tracking payments."}</p>
            {!filtered && <Link href="/invoices/new" className="btn">New invoice</Link>}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {invoices.map((r) => (
              <li key={r.id} className="min-w-0">
                <Link href={`/invoices/${r.id}`} className="card block hover:bg-surface2" data-testid={`invoice-row-${r.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{r.number}</div>
                      <div className="text-sm break-words">{r.clientName || "No client"}</div>
                      <div className="text-xs text-muted break-words">{r.categoryName ?? "No category"}</div>
                    </div>
                    <span className="shrink-0"><StatusBadge status={r.status} /></span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 mt-3 text-sm [&>div]:min-w-0 [&_dd]:break-words">
                    <div><dt className="label !mb-0">Total</dt><dd>{rm(r.total)}</dd></div>
                    <div><dt className="label !mb-0">Balance</dt><dd className={r.balance > 0 ? "text-amber" : "text-ok"}>{rm(r.balance)}</dd></div>
                    <div><dt className="label !mb-0">Next due</dt><dd>{r.balance > 0 ? fmtDate(r.nextDue) : "-"}</dd></div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
