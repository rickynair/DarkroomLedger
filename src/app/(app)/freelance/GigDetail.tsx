import { Suspense } from "react";
import Link from "next/link";
import { gigProfit } from "@/lib/gigs";
import { listGigExpenses } from "@/lib/expenses";
import { linksFor } from "@/lib/google/sync";
import { activeConnection } from "@/lib/google/client";
import { normalisePhone, reachPhone } from "@/lib/whatsapp";
import { rm } from "@/lib/money";
import { dayLabel, STAGE_LABEL } from "@/lib/freelance";
import { CalendarCard } from "../calendar/CalendarCard";
import { GigExpenses } from "../gigs/GigExpenses";
import { AddExpensesToInvoice, GigProfit } from "../gigs/GigProfit";
import type { Job } from "./data";
import { JobActions } from "./JobActions";
import { DeleteJob } from "./DeleteJob";

export async function GigDetail({ job, today, titleAs: Title }: { job: Job; today: string; titleAs: "h1" | "h2" }) {
  const g = job.gig;
  const [expenses, profit, links, conn] = await Promise.all([listGigExpenses(g.id), gigProfit(g.id), linksFor("gig", g.id), activeConnection()]);
  const time = g.start_time ? `${g.start_time}${g.end_time ? `–${g.end_time}` : ""}` : g.shoot_time;
  const phone = reachPhone(job.client?.phone, g.owner_contact);
  const dial = normalisePhone(phone);
  return (
    <article className="grid grid-cols-1 gap-4 min-w-0" data-testid="gig-detail" key={g.id}>
      <header className="grid grid-cols-1 gap-1">
        <Title className="page-title break-words">{g.name}</Title>
        <p className="text-lg font-bold tabular-nums">{rm(job.view.amount)}</p>
        <p className="text-sm">{g.shoot_date ? dayLabel(g.shoot_date, today) : "No date"}{time ? ` · ${time}` : ""}</p>
        {g.location && <p className="text-sm break-words">{g.location}</p>}
        <p className="text-sm text-muted break-words">
          {[job.view.who || "No client", g.owner_contact].filter(Boolean).join(" · ")} · {g.shooter_role}
        </p>
        {dial && <a href={`tel:+${dial}`} className="text-sm text-amber underline min-h-11 inline-flex items-center w-fit">Call {phone}</a>}
        <p className="flex flex-wrap gap-2">
          <span className="badge" data-testid="detail-stage">{STAGE_LABEL[job.stage]}</span>
          {job.view.invoice && <span className="badge" data-testid="detail-gig-invoice-status">Invoice: {job.view.invoice.status}</span>}
        </p>
      </header>
      <JobActions job={job.view} today={today} prefix="detail-" />
      {(g.notes || g.next_action) && (
        <section className="card grid gap-1" aria-label="Notes">
          <h2 className="text-base font-semibold">Notes</h2>
          {g.next_action && <p className="text-sm break-words">Next: {g.next_action}</p>}
          {g.notes && <p className="text-sm whitespace-pre-wrap break-words">{g.notes}</p>}
        </section>
      )}
      <Suspense fallback={<p className="text-sm text-muted" role="status">Checking Google Calendar…</p>}>
        <CalendarCard kind="gig" id={g.id} />
      </Suspense>
      <details className="card" data-testid="detail-money">
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Expenses and profit</summary>
        <div className="grid gap-4 mt-2">
          <AddExpensesToInvoice gig={g} unbilled={profit?.unbilled ?? 0} />
          <GigExpenses gigId={g.id} shootDate={g.shoot_date} today={today} expenses={expenses} />
          {profit && <GigProfit profit={profit} />}
        </div>
      </details>
      <Link href={`/gigs/${g.id}/edit`} className="btn btn-ghost w-full sm:w-fit" data-testid="detail-edit">Edit all details</Link>
      <DeleteJob id={g.id} name={g.name} invoice={g.invoice?.number} calendar={!!conn && links.length > 0} />
    </article>
  );
}
