import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listJobs, type JobStatus } from "@/lib/jobs";
import { isYm } from "@/lib/earnings";
import { todayKL } from "@/lib/dates";
import { rm } from "@/lib/money";
import { fmtDate } from "../invoices/ui";
import { CalendarInboxLink } from "../calendar/InboxLink";
import { CalendarNotice } from "../calendar/CalendarCard";
import { gigTotals, listGigs } from "@/lib/gigs";
import { listCategories } from "@/lib/catalog";
import { BOOKING_STATUSES } from "@/lib/bookings";
import { listDocuments } from "@/lib/documents";
import { getMsgBiz } from "@/lib/reminders";
import { jobNextStep } from "@/lib/nextstep";
import { appOrigin } from "@/lib/google/config";
import { sharePath } from "@/lib/share";
import { NextStepButton } from "./NextStepButton";
import { GigInvoiceBlock } from "../gigs/GigInvoiceBlock";
import { markGigPaidAction } from "../gigs/actions";
import { ActionButton } from "../invoices/ActionButton";
import { currentYm, monthLabel } from "@/lib/earnings";

type SP = { kind?: string; q?: string; status?: string; filter?: string; ym?: string; saved?: string; deleted?: string; cal?: string; gig?: string; stage?: string; cat?: string };

const STATUSES: JobStatus[] = ["Upcoming", "To invoice", "Awaiting payment", "Paid"];
const KINDS = [{ k: "", label: "All" }, { k: "own", label: "Own" }, { k: "freelance", label: "Freelance" }] as const;
const BADGE: Record<JobStatus, string> = {
  Upcoming: "badge badge-sent", "To invoice": "badge badge-overdue", "Awaiting payment": "badge badge-overdue", Paid: "badge badge-paid", Cancelled: "badge",
};
const chip = (on: boolean) =>
  `min-h-11 px-3 inline-flex items-center rounded-full border text-sm whitespace-nowrap ${on ? "border-amber text-amber bg-surface2 font-semibold" : "border-line text-muted"}`;

/** Jobs = own bookings and freelance gigs in one list, date order, one status label per row. */
export default async function JobsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const kind = sp.kind === "own" || sp.kind === "freelance" ? sp.kind : "";
  const status = STATUSES.find((s) => s === sp.status) ?? "";
  const q = sp.q?.trim() ?? "";
  const ym = isYm(sp.ym) ? sp.ym : "";
  const stage = (BOOKING_STATUSES as readonly string[]).includes(sp.stage ?? "") ? sp.stage! : "";
  const cat = Number(sp.cat) > 0 ? Number(sp.cat) : 0;
  const unpaidOnly = sp.filter === "unpaid";
  const handoverOnly = sp.filter === "handover";
  const [ny, nm] = currentYm().split("-").map(Number);
  const categories = kind === "freelance" ? [] : await listCategories();
  const [all, totals, monthTotals, gigList, invoices, biz, origin] = await Promise.all([
    listJobs(),
    kind === "freelance" ? gigTotals() : Promise.resolve(null),
    kind === "freelance" ? gigTotals({ year: ny, month: nm }) : Promise.resolve(null),
    kind === "freelance" ? listGigs() : Promise.resolve([]),
    listDocuments({ type: "invoice" }),
    getMsgBiz(),
    appOrigin(),
  ]);
  const byBooking = new Map<number, typeof invoices>(), byGig = new Map<number, typeof invoices>();
  for (const d of invoices) {
    if (d.bookingId) byBooking.set(d.bookingId, [...(byBooking.get(d.bookingId) ?? []), d]);
    if (d.gigId) byGig.set(d.gigId, [...(byGig.get(d.gigId) ?? []), d]);
  }
  const gigById = new Map(gigList.map((g) => [g.id, g]));
  const today = todayKL();
  const lc = q.toLowerCase();
  const rows = all.filter((r) =>
    (!kind || r.kind === kind) && (!stage || r.stage === stage) && (!cat || r.categoryId === cat) && (!status || r.status === status) && (!ym || r.date?.startsWith(ym)) &&
    (!unpaidOnly || (r.status !== "Paid" && r.status !== "Cancelled")) && (!handoverOnly || r.handover) &&
    (!lc || `${r.title} ${r.who} ${r.where} ${r.search ?? ""}`.toLowerCase().includes(lc)));
  const href = (o: { kind?: string; status?: string; stage?: string; cat?: string }) => {
    const p = new URLSearchParams();
    const k = o.kind ?? kind, s = o.status ?? status, st = o.stage ?? stage, ct = o.cat ?? (cat ? String(cat) : "");
    if (k) p.set("kind", k);
    if (s) p.set("status", s);
    if (st) p.set("stage", st);
    if (ct) p.set("cat", ct);
    if (q) p.set("q", q);
    return `/jobs${p.size ? `?${p}` : ""}`;
  };
  let loud = 0;
  const filtered = !!(status || stage || cat || q || ym || unpaidOnly || handoverOnly);
  const owed = rows.filter((r) => r.status === "To invoice" || r.status === "Awaiting payment").length;

  return (
    <div className="grid gap-4 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Jobs</h1>
        <Link href="/jobs/new" data-testid="job-new" className="btn">Add job</Link>
      </div>
      {sp.saved && <p role="status" className="text-ok text-sm" data-testid="gigs-saved">Saved.</p>}
      {sp.deleted && <p role="status" className="text-ok text-sm">Job deleted.</p>}
      <CalendarNotice cal={sp.cal} kind="gig" id={Number(sp.gig)} />
      <div role="tablist" aria-label="Job type" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {KINDS.map((t) => (
          <Link key={t.k} role="tab" aria-selected={kind === t.k} href={href({ kind: t.k })} data-testid={`jobs-kind-${t.k || "all"}`}
            className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${kind === t.k ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>{t.label}</Link>
        ))}
      </div>
      {totals && monthTotals && (
        <section className="grid grid-cols-2 gap-3" aria-label="Freelance totals">
          <div className="card min-w-0 !p-3"><div className="label">To collect</div><div className="font-bold text-amber break-words" data-testid="gigs-unpaid-total">{rm(totals.unpaid)}</div></div>
          <div className="card min-w-0 !p-3"><div className="label">This month</div><div className="font-bold break-words" data-testid="gigs-month-total">{rm(monthTotals.total)}</div></div>
          <p className="col-span-2 text-xs text-muted -mt-1" data-testid="gigs-count">{totals.count} job{totals.count === 1 ? "" : "s"} in total</p>
        </section>
      )}
      <CalendarInboxLink compact />
      <form role="search" className="flex gap-2">
        {kind && <input type="hidden" name="kind" value={kind} />}
        {status && <input type="hidden" name="status" value={status} />}
        {stage && <input type="hidden" name="stage" value={stage} />}
        {cat > 0 && <input type="hidden" name="cat" value={cat} />}
        <label htmlFor="job-search" className="sr-only">Search jobs</label>
        <input id="job-search" name="q" type="search" defaultValue={q} data-testid="job-search" placeholder="Search job, client or place" className="input" />
        <button type="submit" className="btn btn-ghost shrink-0">Search</button>
      </form>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by status">
        <Link href={href({ status: "" })} className={chip(!status)} data-testid="jobs-status-all">All</Link>
        {STATUSES.map((s) => <Link key={s} href={href({ status: s })} className={chip(status === s)} data-testid={`jobs-status-${s.toLowerCase().replace(/ /g, "-")}`}>{s}</Link>)}
      </div>
      {kind !== "freelance" && (
        <details className="card !p-3" open={!!(stage || cat)} data-testid="jobs-more-filters">
          <summary className="font-semibold cursor-pointer min-h-11 flex items-center">More filters (stage, category)</summary>
          <div className="grid gap-2 mt-2">
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by stage">
              <Link href={href({ stage: "" })} className={chip(!stage)} data-testid="jobs-stage-all">Any stage</Link>
              {BOOKING_STATUSES.map((s) => <Link key={s} href={href({ stage: s })} className={chip(stage === s)} data-testid={`jobs-stage-${s}`}>{s.charAt(0).toUpperCase() + s.slice(1)}</Link>)}
            </div>
            {categories.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
                <Link href={href({ cat: "" })} className={chip(!cat)} data-testid="jobs-cat-all">Any category</Link>
                {categories.map((c) => <Link key={c.id} href={href({ cat: String(c.id) })} className={chip(cat === c.id)} data-testid={`jobs-cat-${c.id}`}>{c.name}</Link>)}
              </div>
            )}
          </div>
        </details>
      )}
      {ym && <p className="text-sm text-muted flex items-center gap-2" data-testid="gigs-ym">Showing {monthLabel(ym, true)} <Link href={`/jobs${kind ? `?kind=${kind}` : ""}`} className="underline">Clear</Link></p>}
      {filtered && <Link href={href({ status: "" }).split("?")[0] + (kind ? `?kind=${kind}` : "")} className="text-sm text-muted underline w-fit min-h-11 inline-flex items-center" data-testid="jobs-clear">Clear filters</Link>}
      {owed > 0 && !status && <p className="text-xs text-muted" data-testid="jobs-owed">{owed} job{owed === 1 ? "" : "s"} waiting to be invoiced or paid.</p>}

      {rows.length === 0 ? (
        <div className="card text-center py-10 grid gap-3 justify-items-center" data-testid="jobs-empty">
          <p className="text-muted">{filtered ? "No jobs match your filters." : "No jobs yet. Add your first one."}</p>
          {!filtered && <Link href="/jobs/new" className="btn">Add job</Link>}
        </div>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2 list-none p-0 m-0" data-testid="job-list">
          {rows.map((r) => (
            <li key={r.key} className="min-w-0">
              <Link href={r.href} data-testid={r.kind === "own" ? `booking-card-${r.id}` : `gig-card-${r.id}`} className="card block !py-3 hover:bg-surface2">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold break-words min-w-0">{r.title}</span>
                  <span className={`${BADGE[r.status]} shrink-0`} data-testid={`job-status-${r.key}`}>{r.status}</span>
                </div>
                <div className="text-sm text-muted mt-0.5 break-words">{[r.who, r.category, r.where].filter(Boolean).join(" · ") || "No client"}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted mt-1.5">
                  <span>{r.date ? `${fmtDate(r.date)}${r.time ? ` ${r.time}` : ""}${r.date === today ? " · Today" : ""}` : "No date"}</span>
                  <span className="badge" data-testid={`job-kind-${r.key}`}>{r.kind === "own" ? "Own" : "Freelance"}</span>
                  {r.alerts?.map((a) => (
                    <span key={a.id} className={`badge badge-${a.tone}`} data-testid={`booking-card-${a.id}-${r.id}`}>{a.id === "delivery" && a.tone === "sent" ? `Due ${fmtDate(a.label.slice(4))}` : a.label}</span>
                  ))}
                  {r.handover && <span className="badge badge-sent">Photos to hand over</span>}
                  {r.amount > 0 && <span className="font-semibold text-fg">{rm(r.amount)}</span>}
                </div>
              </Link>
              {(() => {
                const step = jobNextStep(r, (r.kind === "own" ? byBooking : byGig).get(r.id) ?? [], { biz, link: (id) => `${origin}${sharePath(id)}`, today });
                // Freelance rows already show Create invoice / Mark paid below; the next-step button adds Send and Chase.
                const show = step && !(r.kind === "freelance" && (step.kind === "create" || step.kind === "paid"));
                // Only the first few jobs that need something get the strong button; the rest are quiet, so the list does not shout everywhere.
                const strong = show && loud < 3;
                if (strong) loud++;
                return show ? <div className="mt-2"><NextStepButton step={step!} jobKey={r.key} quiet={!strong} /></div> : null;
              })()}
              {r.kind === "freelance" && gigById.get(r.id) && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <GigInvoiceBlock gig={gigById.get(r.id)!} compact />
                  {!gigById.get(r.id)!.paid && !gigById.get(r.id)!.invoice?.counted && (
                    <ActionButton action={markGigPaidAction.bind(null, r.id)} label="Mark paid" className="btn btn-ghost min-h-11 grow" testid={`gig-quickpaid-${r.id}`} />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
