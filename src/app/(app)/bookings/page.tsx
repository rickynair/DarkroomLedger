import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { unpaidCostsByBooking } from "@/lib/costs";
import { listBookings, BOOKING_STATUSES, type BookingListRow } from "@/lib/bookings";
import { listCategories } from "@/lib/catalog";
import { gigTotals, listGigs, type Gig } from "@/lib/gigs";
import { GigInvoiceBlock } from "../gigs/GigInvoiceBlock";
import { moveBookingAction } from "./actions";
import { ActionButton } from "../invoices/ActionButton";
import { markGigPaidAction } from "../gigs/actions";
import { currentYm, isYm, monthLabel } from "@/lib/earnings";
import { todayKL } from "@/lib/dates";
import { rm } from "@/lib/money";
import { fmtDate } from "../invoices/ui";
import { ALBUM_LABELS } from "@/lib/album";
import { CalendarInboxLink } from "../calendar/InboxLink";
import { query } from "@/lib/db";
import { shootsByMonth, MONTHS_SHORT } from "@/lib/earnings";
import { HBars, ShootColumns } from "@/components/charts/Charts";
import { CalendarNotice } from "../calendar/CalendarCard";

type SP = { tab?: string; q?: string; status?: string; category?: string; filter?: string; ym?: string; saved?: string; deleted?: string; cal?: string; gig?: string; view?: string };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const FINISHED = ["delivered", "closed", "cancelled"];
const chip = (on: boolean) =>
  `min-h-11 px-3 inline-flex items-center rounded-full border text-sm whitespace-nowrap ${on ? "border-amber text-amber bg-surface2 font-semibold" : "border-line text-muted"}`;

export default async function BookingsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const freelance = sp.tab === "freelance";
  const year = Number(todayKL().slice(0, 4));
  const [shoots, stages] = await Promise.all([
    shootsByMonth(year),
    query<{ status: string; n: number }>("select status, count(*)::int n from bookings where status in ('enquiry','confirmed','shot','editing','delivered') group by 1"),
  ]);
  const FUNNEL = ["enquiry", "confirmed", "shot", "editing", "delivered"] as const;
  return (
    <div className="grid gap-4 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Bookings</h1>
        {freelance
          ? <Link href="/gigs/new" className="btn" data-testid="gigs-new">New job</Link>
          : <Link href="/bookings/new" data-testid="booking-new" className="btn">New booking</Link>}
      </div>
      <div role="tablist" aria-label="Job type" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {[{ k: "", label: "My jobs" }, { k: "freelance", label: "Freelance" }].map((t) => {
          const on = (t.k === "freelance") === freelance;
          return (
            <Link key={t.k} role="tab" aria-selected={on} href={t.k ? "/bookings?tab=freelance" : "/bookings"} data-testid={`tab-${t.k || "mine"}`}
              className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${on ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>
              {t.label}
            </Link>
          );
        })}
      </div>
      <CalendarInboxLink compact />
      <details className="card" data-testid="bookings-charts">
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Busy months &amp; pipeline</summary>
        <div className="grid gap-4 mt-2">
          <div><h2 className="label">Shoots per month, {year}</h2><ShootColumns rows={shoots} labels={MONTHS_SHORT} /></div>
          <div>
            <h2 className="label">Where my jobs are now</h2>
            <HBars testid="pipeline-funnel" ariaLabel="My jobs by stage"
              rows={FUNNEL.map((f) => { const n = stages.find((s) => s.status === f)?.n ?? 0; return { label: cap(f), value: n, text: String(n) }; })} />
          </div>
        </div>
      </details>
      {freelance ? <FreelanceTab sp={sp} /> : <MyJobsTab sp={sp} />}
    </div>
  );
}

function BookingRow({ b, toPay }: { b: BookingListRow; toPay?: number }) {
  return (
    <li>
      <Link href={`/bookings/${b.id}`} data-testid={`booking-card-${b.id}`} className="card block !py-3 hover:bg-surface2">
        <div className="flex items-start justify-between gap-3">
          <span className="font-semibold break-words min-w-0">{b.title}</span>
          <span className="badge shrink-0" data-testid={`booking-card-status-${b.id}`}>{cap(b.status)}</span>
        </div>
        <div className="text-sm text-muted mt-0.5 break-words">
          {b.clientName || "No client"}{b.categoryName && ` · ${b.categoryName}`}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted mt-1.5">
          <span>{b.nextEventDate ? fmtDate(b.nextEventDate) : "No date"}</span>
          <span className={b.progress.complete ? "text-ok" : ""} data-testid={`booking-card-progress-${b.id}`}>{b.progress.label}</span>
          {b.balance > 0 && <span className="text-amber font-semibold">{rm(b.balance)} to collect</span>}
          {b.deliveryOverdue ? <span className="badge badge-overdue" data-testid={`booking-card-delivery-${b.id}`}>Delivery overdue</span>
            : b.awaitingDelivery ? <span className="badge badge-sent" data-testid={`booking-card-delivery-${b.id}`}>Due {fmtDate(b.dueDate)}</span> : null}
          {b.followUpDue && <span className="badge badge-overdue" data-testid={`booking-card-followup-${b.id}`}>Follow up</span>}
          {b.hasAlbum && b.albumStatus !== "none" && b.status !== "closed" && <span className="badge" data-testid={`booking-card-album-${b.id}`}>Album: {ALBUM_LABELS[b.albumStatus]}</span>}
          {!!toPay && <span className="badge" data-testid={`booking-card-topay-${b.id}`}>{rm(toPay)} to pay</span>}
        </div>
      </Link>
    </li>
  );
}

async function MyJobsTab({ sp }: { sp: SP }) {
  const q = sp.q?.trim() ?? "";
  const status = sp.status?.trim() ?? "";
  const category = Number(sp.category) || 0;
  const [rows, categories] = await Promise.all([
    listBookings({ search: q, status: status || null, categoryId: category || null }),
    listCategories(),
  ]);
  const toPay = await unpaidCostsByBooking(rows.map((b) => b.id));
  const filtered = !!(q || status || category);
  const today = todayKL();
  const week = new Date(`${today}T00:00:00Z`); week.setUTCDate(week.getUTCDate() + 7);
  const weekEnd = week.toISOString().slice(0, 10);
  const byDate = (a: BookingListRow, b: BookingListRow) => (a.nextEventDate ?? "9999").localeCompare(b.nextEventDate ?? "9999");
  const active = rows.filter((b) => !FINISHED.includes(b.status)).sort(byDate);
  const groups = [
    { id: "week", label: "This week", rows: active.filter((b) => b.nextEventDate && b.nextEventDate >= today && b.nextEventDate <= weekEnd) },
    { id: "later", label: "Later", rows: active.filter((b) => !(b.nextEventDate && b.nextEventDate >= today && b.nextEventDate <= weekEnd)) },
    { id: "done", label: "Finished", rows: rows.filter((b) => FINISHED.includes(b.status)) },
  ].filter((g) => g.rows.length);

  return (
    <>
      <form role="search" className="grid gap-2">
        <div className="flex gap-2">
          <label htmlFor="booking-search" className="sr-only">Search bookings</label>
          <input id="booking-search" name="q" type="search" defaultValue={q} data-testid="booking-search" placeholder="Search title, client or company" className="input" />
          <button type="submit" className="btn btn-ghost shrink-0">Search</button>
        </div>
        <details className="text-sm" open={!!(status || category)}>
          <summary className="cursor-pointer text-muted min-h-11 flex items-center" data-testid="booking-filters">Filters{status || category ? " (on)" : ""}</summary>
          <div className="grid gap-2 sm:grid-cols-[11rem_14rem_auto] pb-1">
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
            <button type="submit" className="btn btn-ghost">Apply</button>
          </div>
        </details>
      </form>
      <Link href="/bookings/vendors" className="text-sm text-muted underline min-h-11 inline-flex items-center w-fit" data-testid="bookings-vendors-link">People I pay</Link>
      {filtered && <Link href="/bookings" className="text-sm text-muted underline" data-testid="booking-clear">Clear filters</Link>}
      <div className="flex gap-2" aria-label="View">
        <Link href="/bookings" className={chip(sp.view !== "board")} data-testid="view-list">List</Link>
        <Link href="/bookings?view=board" className={chip(sp.view === "board")} data-testid="view-board">Board</Link>
      </div>
      {sp.view === "board" ? <Board rows={rows} /> : rows.length === 0 ? (
        <div className="card text-center py-10" data-testid="bookings-empty">
          <p className="text-muted">{filtered ? "No bookings match your filters." : "No bookings yet. Create one to track a job from enquiry to delivery."}</p>
          {!filtered && <Link href="/bookings/new" className="btn mt-4">Create booking</Link>}
        </div>
      ) : (
        <div className="grid gap-4" data-testid="booking-list">
          {groups.map((g) => (
            <section key={g.id} aria-label={g.label} className="grid gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{g.label} · {g.rows.length}</h2>
              <ul className="grid gap-2 md:grid-cols-2">{g.rows.map((b) => <BookingRow key={b.id} b={b} toPay={toPay.get(b.id)} />)}</ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

const STAGES = ["enquiry", "confirmed", "shot", "editing", "delivered"] as const;

/** Each stage as a column-like block; every card has one-tap buttons to move it a stage forward or back. */
function Board({ rows }: { rows: BookingListRow[] }) {
  return (
    <div className="grid gap-4" data-testid="booking-board">
      {STAGES.map((st, i) => {
        const here = rows.filter((b) => b.status === st);
        return (
          <section key={st} aria-label={cap(st)} className="grid gap-2" data-testid={`board-${st}`}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{cap(st)} · {here.length}</h2>
            {here.length === 0 ? <p className="text-xs text-muted">Nothing here.</p> : (
              <ul className="grid gap-2 md:grid-cols-2 list-none p-0 m-0">
                {here.map((b) => (
                  <li key={b.id} className="card !p-3 grid gap-2" data-testid={`board-card-${b.id}`}>
                    <Link href={`/bookings/${b.id}`} className="grid gap-0.5">
                      <span className="font-semibold break-words">{b.title}</span>
                      <span className="text-xs text-muted">{b.clientName || "No client"}{b.nextEventDate ? ` · ${fmtDate(b.nextEventDate)}` : ""}</span>
                    </Link>
                    <div className="flex gap-2">
                      {i > 0 && (
                        <form action={moveBookingAction} className="flex-1"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value={STAGES[i - 1]} />
                          <button className="btn btn-ghost w-full" data-testid={`board-back-${b.id}`}>← {cap(STAGES[i - 1])}</button></form>
                      )}
                      {i < STAGES.length - 1 && (
                        <form action={moveBookingAction} className="flex-1"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value={STAGES[i + 1]} />
                          <button className="btn w-full" data-testid={`board-next-${b.id}`}>{cap(STAGES[i + 1])} →</button></form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

const PaidBadge = ({ g }: { g: Gig }) => <span className={`badge ${g.paid ? "badge-paid" : "badge-overdue"}`}>{g.paid ? "Paid" : "Unpaid"}</span>;

async function FreelanceTab({ sp }: { sp: SP }) {
  const filter = sp.filter === "unpaid" || sp.filter === "handover" ? sp.filter : "";
  const ym = isYm(sp.ym) ? sp.ym : "";
  const [y, m] = ym ? ym.split("-").map(Number) : [null, null];
  const nowYm = currentYm();
  const [ny, nm] = nowYm.split("-").map(Number);
  const [gigs, all, thisMonth] = await Promise.all([
    listGigs({ year: y, month: m, unpaid: filter === "unpaid", handover: filter === "handover", sort: "desc" }),
    gigTotals(),
    gigTotals({ year: ny, month: nm }),
  ]);
  const href = (o: { filter?: string; ym?: string }) => {
    const p = new URLSearchParams({ tab: "freelance" });
    const f = o.filter ?? filter, d = o.ym ?? ym;
    if (f) p.set("filter", f);
    if (d) p.set("ym", d);
    return `/bookings?${p}`;
  };
  const filtered = !!(filter || ym);
  return (
    <>
      {sp.saved && <p role="status" className="text-ok text-sm" data-testid="gigs-saved">Saved.</p>}
      <CalendarNotice cal={sp.cal} kind="gig" id={Number(sp.gig)} />
      {sp.deleted && <p role="status" className="text-ok text-sm">Job deleted.</p>}
      <section className="grid grid-cols-2 gap-3" aria-label="Freelance totals">
        <div className="card min-w-0 !p-3"><div className="label">To collect</div><div className="font-bold text-amber break-words" data-testid="gigs-unpaid-total">{rm(all.unpaid)}</div></div>
        <div className="card min-w-0 !p-3"><div className="label">This month</div><div className="font-bold break-words" data-testid="gigs-month-total">{rm(thisMonth.total)}</div></div>
        <p className="col-span-2 text-xs text-muted -mt-1" data-testid="gigs-count">{all.count} job{all.count === 1 ? "" : "s"} in total</p>
      </section>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter freelance jobs">
        <Link href={href({ filter: "", ym: "" })} className={chip(!filtered)} data-testid="gigs-chip-all">All</Link>
        <Link href={href({ filter: "unpaid" })} className={chip(filter === "unpaid")} data-testid="gigs-chip-unpaid">Unpaid</Link>
        <Link href={href({ filter: "handover" })} className={chip(filter === "handover")} data-testid="gigs-chip-handover">Photos to hand over</Link>
        <Link href={href({ ym: ym === nowYm ? "" : nowYm })} className={chip(ym === nowYm)} data-testid="gigs-chip-month">This month</Link>
      </div>
      {ym && ym !== nowYm && (
        <p className="text-sm text-muted flex items-center gap-2" data-testid="gigs-ym">Showing {monthLabel(ym, true)} <Link href={href({ ym: "" })} className="underline">Clear</Link></p>
      )}
      {gigs.length === 0 ? (
        <div className="card text-sm text-muted grid gap-3 justify-items-start">
          <p>{filtered ? "No freelance jobs match this filter." : "No freelance jobs yet. Add jobs where you are hired as a main or 2nd shooter."}</p>
          {!filtered && <Link href="/gigs/new" className="btn">New job</Link>}
        </div>
      ) : (
        <>
        <Link href="/gigs/fix" className="text-sm text-muted underline min-h-11 inline-flex items-center w-fit" data-testid="gigs-fix-link">Tidy up roles &amp; photo status</Link>
        <ul className="grid gap-2 md:grid-cols-2" data-testid="gig-list">
          {gigs.map((g) => (
            <li key={g.id} className="min-w-0 card !p-0 hover:bg-surface2">
              <Link href={`/gigs/${g.id}/edit`} className="block px-4 py-3" data-testid={`gig-card-${g.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold break-words min-w-0">{g.name}</span>
                  <span className="font-semibold shrink-0">{rm(g.payment_amount)}</span>
                </div>
                <div className="text-sm text-muted mt-0.5 break-words">{[g.owner_name, g.shooter_role].filter(Boolean).join(" · ")}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted mt-1.5">
                  <span>{g.shoot_date ? `${fmtDate(g.shoot_date)}${g.shoot_time ? ` ${g.shoot_time}` : ""}${g.start_time ? ` (${g.start_time}${g.end_time ? `\u2013${g.end_time}` : ""})` : ""}` : "No date"}</span>
                  <PaidBadge g={g} />
                  {g.photos_handover === "Incomplete" && <span className="badge badge-sent">Photos to hand over</span>}
                </div>
              </Link>
              <div className="px-4 pb-3 grid gap-2">
                <GigInvoiceBlock gig={g} compact />
                {!g.paid && !g.invoice?.counted && (
                  <ActionButton action={markGigPaidAction.bind(null, g.id)} label="Mark paid" className="btn btn-ghost w-full" testid={`gig-quickpaid-${g.id}`} />
                )}
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </>
  );
}
