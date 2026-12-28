import Link from "next/link";
import { Icon } from "@/components/icons";
import { TabLinks } from "@/components/ui/TabLinks";
import { BOOKING_STATUSES } from "@/lib/bookings";
import { rm } from "@/lib/money";
import { ownNextStep, STAGE_LABELS, STAGE_TABS } from "@/lib/own";
import { newJobHref } from "@/lib/section";
import { CalendarNotice } from "../calendar/CalendarCard";
import { CalendarInboxLink } from "../calendar/InboxLink";
import { fmtDate } from "../invoices/ui";
import { NextStepButton } from "../jobs/NextStepButton";
import { DeliveredButton } from "./_job/DeliveredToggle";
import { listHref, type OwnListModel } from "./list-data";
import { MonthPicker } from "./MonthPicker";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const Chip = ({ on, href, testid, children }: { on: boolean; href: string; testid: string; children: React.ReactNode }) => (
  <Link href={href} data-testid={testid} aria-current={on ? "page" : undefined}
    className={`min-h-11 min-w-11 px-3 inline-flex items-center justify-center gap-1.5 rounded-full border text-sm whitespace-nowrap ${on ? "border-amber text-amber bg-surface2 font-semibold" : "border-line text-muted"}`}>
    {on && <Icon d="M4 12l5 5L20 6" size={16} />}{children}
  </Link>
);

const EMPTY = { upcoming: "No upcoming jobs.", progress: "Nothing in progress.", done: "No finished jobs yet." };

export function OwnList({ model, selectedId, heading: H = "h1" }: { model: OwnListModel; selectedId?: number; heading?: "h1" | "h2" }) {
  const { sp, keep, asked, tab, rows, counts, filtered, categories, cat, stage } = model;
  const tabbed: Record<string, string> = asked ? { tab: asked, ...keep } : keep;
  const chipHref = (key: "cat" | "stage", value: string) => {
    const p = { ...keep };
    if (value) p[key] = value; else delete p[key];
    return listHref("/own", p);
  };
  let loud = 0;

  return (
    <div className="grid gap-3 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <H className="page-title">Own jobs</H>
        <Link href={newJobHref("own")} data-testid="job-new" className="btn" aria-label="New own job"><Icon d="M12 5v14M5 12h14" size={18} />New</Link>
      </div>
      {!selectedId && sp.deleted && <p role="status" className="text-ok text-sm">Job deleted.</p>}
      {!selectedId && <CalendarNotice cal={sp.cal} kind="booking" id={Number(sp.gig)} />}
      <CalendarInboxLink compact />
      <TabLinks label="Jobs by stage" testid="own-tab" current={tab}
        tabs={STAGE_TABS.map((t) => ({ id: t, label: STAGE_LABELS[t], count: counts[t], href: listHref("/own", { tab: t, ...keep }) }))} />
      <form role="search" action="/own" className="grid grid-cols-[minmax(0,1fr)_8.75rem_auto] items-end gap-2">
        {Object.entries(keep).filter(([k]) => k !== "q" && k !== "ym").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label htmlFor="job-search" className="sr-only">Search client or venue</label>
        <input key={model.q} id="job-search" name="q" type="search" defaultValue={model.q} data-testid="job-search" placeholder="Search" className="input" />
        <MonthPicker value={model.ym} />
        <button type="submit" className="btn btn-ghost !px-0 min-w-11" aria-label="Search"><Icon d="M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4 4" size={20} /></button>
      </form>
      <details className="min-w-0" open={!!(stage || cat)} data-testid="jobs-more-filters">
        <summary className="cursor-pointer text-sm font-semibold text-muted min-h-11 flex items-center w-fit pr-3">Filter</summary>
        <div className="grid gap-2">
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
              <Chip on={!cat} href={chipHref("cat", "")} testid="jobs-cat-all">Any category</Chip>
              {categories.map((c) => <Chip key={c.id} on={cat === c.id} href={chipHref("cat", String(c.id))} testid={`jobs-cat-${c.id}`}>{c.name}</Chip>)}
            </div>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by stage">
            <Chip on={!stage} href={chipHref("stage", "")} testid="jobs-stage-all">Any stage</Chip>
            {BOOKING_STATUSES.map((s) => <Chip key={s} on={stage === s} href={chipHref("stage", s)} testid={`jobs-stage-${s}`}>{cap(s)}</Chip>)}
          </div>
        </div>
      </details>
      {filtered && rows.length > 0 && <Link href="/own" className="text-sm text-muted underline w-fit min-h-11 inline-flex items-center" data-testid="jobs-clear">Clear filters</Link>}

      {rows.length === 0 ? (
        <div className="card py-8 grid gap-3 justify-items-center text-center" data-testid="jobs-empty">
          <p className="text-muted">{filtered ? "No jobs match your search or filters." : model.total === 0 ? "No jobs yet." : EMPTY[tab ?? "upcoming"]}</p>
          {filtered
            ? <Link href="/own" className="btn btn-ghost" data-testid="jobs-clear">Clear filters</Link>
            : <Link href={newJobHref("own")} className="btn btn-ghost">Add a job</Link>}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1 items-start list-none p-0 m-0" data-testid="job-list">
          {rows.map((r) => {
            const amount = r.invoiced > 0 ? r.invoiced : (r.expectedAmount ?? 0);
            // Upcoming is the normal state and needs no badge; everything else is said in words.
            const badge = r.status === "cancelled" ? "Cancelled" : r.status === "enquiry" ? "Enquiry" : r.money === "Upcoming" ? null : r.money;
            const step = ownNextStep(r, model.invoices.filter((d) => d.bookingId === r.id), model.stepCtx);
            const quiet = !step || ++loud > 3;
            const cls = `btn w-full ${quiet ? "btn-ghost" : ""}`;
            const current = r.id === selectedId;
            return (
              <li key={r.id} className="min-w-0 grid gap-2">
                <Link href={listHref(`/own/${r.id}`, tabbed)} data-testid={`booking-card-${r.id}`} aria-current={current ? "true" : undefined}
                  className={`card block !py-3 hover:bg-surface2 ${current ? "!border-amber border-l-4 bg-surface2" : ""}`}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-xs text-muted min-w-0">
                      {r.nextEventDate ? `${fmtDate(r.nextEventDate)}${r.nextEventDate === model.today ? " · Today" : ""}` : "No date"}{r.categoryName ? ` · ${r.categoryName}` : ""}
                    </span>
                    {badge && <span className={`badge shrink-0 ${badge === "Paid" ? "badge-paid" : badge === "Enquiry" ? "badge-sent" : badge === "Cancelled" ? "" : "badge-overdue"}`} data-testid={`job-status-b${r.id}`}>{badge}</span>}
                  </span>
                  <span className="block font-semibold break-words mt-1">{r.title}</span>
                  <span className="block text-sm text-muted break-words">{[r.clientName || "No client", r.venue].filter(Boolean).join(" · ")}</span>
                  {(amount > 0 || r.deliveryOverdue || r.awaitingDelivery || r.followUpDue) && (
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm mt-1.5">
                      {amount > 0 && <span className="tabular-nums"><span className="font-semibold">{rm(amount)}</span>{r.balance > 0 && <span className="text-amber"> · {rm(r.balance)} due</span>}</span>}
                      {r.deliveryOverdue ? <span className="badge badge-overdue" data-testid={`booking-card-delivery-${r.id}`}>Delivery overdue</span>
                        : r.awaitingDelivery && <span className="badge badge-sent" data-testid={`booking-card-delivery-${r.id}`}>Photos due {fmtDate(r.dueDate)}</span>}
                      {r.followUpDue && <span className="badge badge-overdue" data-testid={`booking-card-followup-${r.id}`}>Follow up</span>}
                    </span>
                  )}
                </Link>
                {step && (step.kind === "quote" ? <Link href={step.href} className={cls} data-testid={`next-b${r.id}`}>{step.label}</Link>
                  : step.kind === "delivered" ? <DeliveredButton id={r.id} className={cls} testid={`next-b${r.id}`} />
                  : <NextStepButton step={step} jobKey={`b${r.id}`} quiet={quiet} />)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
