import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listBookings, BOOKING_STATUSES } from "@/lib/bookings";
import { listCategories } from "@/lib/catalog";
import { rm } from "@/lib/money";
import { fmtDate } from "../invoices/ui";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; category?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const status = sp.status?.trim() ?? "";
  const category = Number(sp.category) || 0;
  const [rows, categories] = await Promise.all([
    listBookings({ search: q, status: status || null, categoryId: category || null }),
    listCategories(),
  ]);
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Bookings</h1>
        <Link href="/bookings/new" data-testid="booking-new" className="btn">New booking</Link>
      </div>
      <form role="search" className="grid gap-2 sm:grid-cols-[1fr_11rem_14rem_auto]">
        <label htmlFor="booking-search" className="sr-only">Search bookings</label>
        <input id="booking-search" name="q" type="search" defaultValue={q} data-testid="booking-search" placeholder="Search title, client or company" className="input" />
        <label htmlFor="booking-filter-status" className="sr-only">Status</label>
        <select id="booking-filter-status" name="status" defaultValue={status} data-testid="booking-filter-status" className="select">
          <option value="">All statuses</option>
          {BOOKING_STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
        </select>
        <label htmlFor="booking-filter-category" className="sr-only">Category</label>
        <select id="booking-filter-category" name="category" defaultValue={category || ""} data-testid="booking-filter-category" className="select">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="submit" className="btn btn-ghost">Filter</button>
      </form>
      {rows.length === 0 ? (
        <div className="card text-center py-10" data-testid="bookings-empty">
          <p className="text-muted">{q || status || category ? "No bookings match your filters." : "No bookings yet. Create one to track a job from enquiry to delivery."}</p>
          {!q && !status && !category && <Link href="/bookings/new" className="btn mt-4">Create booking</Link>}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="booking-list">
          {rows.map((b) => (
            <li key={b.id}>
              <Link href={`/bookings/${b.id}`} data-testid={`booking-card-${b.id}`} className="card block hover:bg-surface2">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold break-words min-w-0">{b.title}</span>
                  <span className="badge shrink-0" data-testid={`booking-card-status-${b.id}`}>{cap(b.status)}</span>
                </div>
                <div className="text-sm mt-1">{b.clientName || <span className="text-muted">No client</span>}{b.categoryName && <span className="text-muted"> · {b.categoryName}</span>}</div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-muted mt-2">
                  <div><dt className="text-xs">Next event</dt><dd className="text-fg">{fmtDate(b.nextEventDate)}</dd></div>
                  <div><dt className="text-xs">Delivery due</dt><dd className="text-fg">{fmtDate(b.dueDate)}{b.dueDate && b.dueTime ? ` ${b.dueTime}` : ""}</dd></div>
                  <div><dt className="text-xs">Checklist</dt><dd className={b.progress.complete ? "text-ok" : "text-fg"} data-testid={`booking-card-progress-${b.id}`}>{b.progress.label}</dd></div>
                  <div><dt className="text-xs">Invoiced / paid</dt><dd className="text-fg">{rm(b.invoiced)} / {rm(b.paid)}</dd></div>
                  <div className="col-span-2"><dt className="text-xs">Balance</dt><dd className={b.balance > 0 ? "text-amber" : "text-fg"}>{rm(b.balance)}</dd></div>
                </dl>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
