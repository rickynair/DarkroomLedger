import Link from "next/link";
import { gigTotals } from "@/lib/gigs";
import { newJobHref } from "@/lib/section";
import { currentYm, monthLabel } from "@/lib/earnings";
import { rm, round2 } from "@/lib/money";
import { compareJobs, dayLabel, nameAdds, readQuery, STAGE_LABEL, STAGES, type ListQuery, type Stage } from "@/lib/freelance";
import { Icon, ICON } from "@/components/icons";
import { TabLinks } from "@/components/ui/TabLinks";
import { FlashToast } from "@/components/ui/Toast";
import { CalendarInboxLink } from "../calendar/InboxLink";
import { CalendarNotice } from "../calendar/CalendarCard";
import { loadJobs, type Job } from "./data";
import { JobActions } from "./JobActions";
import { InvoiceAll, type Group } from "./InvoiceAll";

const EMPTY: Record<Stage, string> = {
  upcoming: "No upcoming jobs.", waiting: "Nothing is waiting on photos or payment.", completed: "No completed jobs yet.",
};
const INV_BADGE: Record<string, string> = { Draft: "badge-draft", Sent: "badge-sent", "Partially Paid": "badge-partial", Paid: "badge-paid", Overdue: "badge-overdue" };

/** The rows the address asks for, plus the tab counts (which follow the search and filters). */
export async function listData(sp: ListQuery) {
  const query = readQuery(sp);
  const { jobs, today } = await loadJobs();
  const lc = query.q.toLowerCase();
  const match = jobs.filter(({ gig: g, view: v, client }) =>
    (!query.ym || g.shoot_date?.startsWith(query.ym)) &&
    (query.filter !== "unpaid" || !v.paid) && (query.filter !== "paid" || v.paid) && (query.filter !== "handover" || !v.photos) &&
    (!lc || `${g.name} ${g.owner_name} ${g.location} ${client?.name ?? ""} ${client?.company ?? ""}`.toLowerCase().includes(lc)));
  const rows = match.filter((j) => !query.tab || j.stage === query.tab).sort(compareJobs);
  return { query, today, jobs, match, rows };
}

/** Shot, unpaid and uninvoiced, two or more for the same client. */
function invoiceGroups(rows: Job[]): Group[] {
  const by = new Map<string, Job[]>();
  for (const j of rows) {
    const { view: v, gig: g } = j;
    if (j.stage !== "waiting" || v.paid || v.invoice || !v.canInvoice) continue;
    const name = v.client.trim().toLowerCase();
    const key = g.client_id ? String(g.client_id) : rows.find((x) => x.gig.client_id && x.view.client.trim().toLowerCase() === name)?.gig.client_id?.toString() ?? `name-${name.replace(/[^a-z0-9]+/g, "-")}`;
    by.set(key, [...(by.get(key) ?? []), j]);
  }
  return [...by].filter(([, l]) => l.length > 1).map(([key, l]) => ({
    key, client: l[0].view.client, total: round2(l.reduce((s, j) => s + j.view.total, 0)),
    jobs: l.map((j) => ({ id: j.id, label: `${j.date ? dayLabel(j.date, "") : "No date"} · ${j.view.name}`, total: j.view.total })),
  }));
}

function parts(j: Job, today: string) {
  const g = j.gig;
  const time = g.start_time ?? g.shoot_time;
  const place = [j.view.who, g.location].filter(Boolean).join(" · ");
  return {
    when: g.shoot_date ? `${dayLabel(g.shoot_date, today)}${time ? ` · ${time}` : ""}${g.shoot_date === today ? " · Today" : ""}` : "No date",
    title: place || g.name,
    extra: place && nameAdds(g.name, j.view.who, g.location) ? g.name : "",
  };
}

const InvoiceBadge = ({ j, prefix = "" }: { j: Job; prefix?: string }) => j.view.invoice
  ? <span className={`badge ${INV_BADGE[j.view.invoice.status] ?? ""}`} data-testid={`${prefix}gig-invoice-status`}>Invoice: {j.view.invoice.status}</span>
  : null;

export async function FreelanceList({ sp, currentId, titleAs: Title = "h1" }: { sp: ListQuery; currentId?: number; titleAs?: "h1" | "p" }) {
  const [{ query: q, today, jobs, match, rows }, totals, month] = await Promise.all([
    listData(sp), gigTotals(), gigTotals({ year: Number(currentYm().slice(0, 4)), month: Number(currentYm().slice(5)) }),
  ]);
  const rowsView = q.view === "rows" && !currentId;
  const groups = q.tab === "waiting" && !q.filtered ? invoiceGroups(rows) : [];
  const savedMsg = sp.cal === "created" || sp.cal === "linked" ? "Saved and added to your calendar" : "Saved";
  const link = (id: number) => q.href({ path: `/freelance/${id}`, view: "" });
  const view = (on: boolean) => `min-h-11 px-4 inline-flex items-center rounded-lg text-sm ${on ? "bg-surface2 font-semibold" : "text-muted"}`;
  return (
    <div className="grid grid-cols-1 gap-4 min-w-0">
      {sp.saved && <FlashToast key={`${sp.gig}`} message={savedMsg} drop={sp.cal === "failed" ? ["saved"] : ["saved", "cal", "gig"]} />}
      <div className="flex items-center justify-between gap-3">
        <Title className="page-title">Freelance</Title>
        <Link href={newJobHref("freelance")} data-testid="job-new" className="btn" aria-label="New freelance job"><Icon d={ICON.plus} size={18} />New</Link>
      </div>
      <p className="text-sm text-muted -mt-2 flex flex-wrap gap-x-1.5">
        <span>To collect <span className="font-bold text-amber tabular-nums" data-testid="gigs-unpaid-total">{rm(totals.toCollect)}</span></span>
        <span aria-hidden="true">·</span>
        <span>Upcoming <span className="font-bold text-fg tabular-nums" data-testid="gigs-upcoming-total">{rm(totals.upcoming)}</span></span>
        <span aria-hidden="true">·</span>
        <span>{new Date(`${today}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })} <span className="font-bold text-fg tabular-nums" data-testid="gigs-month-total">{rm(month.total)}</span></span>
        <span aria-hidden="true">·</span>
        <span data-testid="gigs-count">{totals.count} job{totals.count === 1 ? "" : "s"} in total</span>
      </p>
      {sp.deleted && <p role="status" className="text-ok text-sm">Job deleted.</p>}
      <CalendarNotice cal={sp.cal} kind="gig" id={Number(sp.gig)} />
      <TabLinks label="Jobs by stage" testid="freelance-tab" current={q.tab}
        tabs={STAGES.map((s) => ({ id: s, label: STAGE_LABEL[s], count: match.filter((j) => j.stage === s).length, href: q.href({ tab: s }) }))} />
      <form role="search" action="/freelance" className="flex gap-2">
        {q.given && <input type="hidden" name="tab" value={q.given} />}
        {q.ym && <input type="hidden" name="ym" value={q.ym} />}
        {q.filter && <input type="hidden" name="filter" value={q.filter} />}
        {q.view && <input type="hidden" name="view" value={q.view} />}
        <label htmlFor="job-search" className="sr-only">Search jobs</label>
        <input key={q.q} id="job-search" name="q" type="search" defaultValue={q.q} data-testid="job-search" placeholder="Search job, client or place" className="input" />
        <button type="submit" className="btn btn-ghost shrink-0">Search</button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <CalendarInboxLink compact />
        {!currentId && (
          <div className="hidden xl:flex ml-auto gap-1" role="group" aria-label="Layout">
            <Link href={q.href({ view: "" })} className={view(!rowsView)} aria-current={!rowsView ? "true" : undefined} data-testid="freelance-view-cards">Cards</Link>
            <Link href={q.href({ view: "rows" })} className={view(rowsView)} aria-current={rowsView ? "true" : undefined} data-testid="freelance-view-rows">Rows</Link>
          </div>
        )}
      </div>
      {q.ym && <p className="text-sm text-muted flex items-center gap-2" data-testid="gigs-ym">Showing {monthLabel(q.ym, true)} · <Link href="/freelance" className="underline min-h-11 inline-flex items-center">Clear</Link></p>}
      {q.filtered && rows.length > 0 && <Link href={q.href({ clear: true })} className="text-sm text-muted underline w-fit min-h-11 inline-flex items-center" data-testid="jobs-clear">Clear filters</Link>}
      <InvoiceAll groups={groups} />

      {rows.length === 0 ? (
        <div className="card text-center py-10 grid gap-3 justify-items-center" data-testid="jobs-empty">
          <p className="text-muted">{q.filtered ? "No jobs match your filters." : jobs.length === 0 ? "No jobs yet." : EMPTY[q.tab ?? "upcoming"]}</p>
          {q.filtered
            ? <Link href={q.href({ clear: true })} className="btn btn-ghost" data-testid="jobs-clear">Clear filters</Link>
            : <Link href={newJobHref("freelance")} className="btn btn-ghost">{jobs.length === 0 ? "Add your first job" : "Add a job"}</Link>}
        </div>
      ) : (
        <>
          <ul className={`grid grid-cols-1 gap-2 md:grid-cols-2 items-start list-none p-0 m-0 ${rowsView ? "xl:hidden" : "xl:grid-cols-1"}`} data-testid="job-list">
            {rows.map((j) => {
              const p = parts(j, today);
              return (
                <li key={j.id} className={`card !p-3 grid grid-cols-1 gap-2 min-w-0 ${currentId === j.id ? "!border-amber" : ""}`}>
                  <Link href={link(j.id)} data-testid={`gig-card-${j.id}`} aria-current={currentId === j.id ? "true" : undefined} className="block min-h-11 rounded-lg hover:bg-surface2">
                    <span className="flex justify-between gap-3 text-sm text-muted">
                      <span className="min-w-0">{p.when}</span>
                      <span className="shrink-0 font-semibold text-fg tabular-nums">{rm(j.view.amount)}</span>
                    </span>
                    <span className="block font-semibold break-words">{p.title}</span>
                    {p.extra && <span className="block text-sm text-muted break-words">{p.extra}</span>}
                    <span className="flex flex-wrap gap-2 mt-1 empty:hidden">
                      {!q.tab && <span className="badge" data-testid={`job-status-g${j.id}`}>{STAGE_LABEL[j.stage]}</span>}
                      <InvoiceBadge j={j} />
                    </span>
                  </Link>
                  <JobActions job={j.view} today={today} fold />
                </li>
              );
            })}
          </ul>
          {rowsView && (
            <div className="hidden xl:block overflow-x-auto card !p-0" role="region" aria-label="Jobs table" tabIndex={0} data-testid="job-table">
              <table className="w-full text-sm border-collapse">
                <thead><tr className="text-left text-muted border-b border-line">{["Date", "Job", "Amount", "Update"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((j) => {
                    const p = parts(j, today);
                    return (
                      <tr key={j.id} className="border-b border-line last:border-0 align-middle">
                        <td className="px-3 py-2 whitespace-nowrap">{p.when}</td>
                        <td className="px-3 py-2 min-w-48">
                          <Link href={link(j.id)} className="min-h-11 flex flex-col justify-center" data-testid={`row-card-${j.id}`}>
                            <span className="font-semibold">{p.title}</span>{p.extra && <span className="text-muted">{p.extra}</span>}
                          </Link>
                          <InvoiceBadge j={j} prefix="row-" />
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{rm(j.view.amount)}</td>
                        <td className="px-3 py-2"><JobActions job={j.view} today={today} prefix="row-" inline /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
