import Link from "next/link";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import {
  addMonths, currentYm, isYm, monthLabel, pctChange, profitByMonth, receivedByMonth, receivedBySource, receivedByClient, expensesByCategory, stillToCollect, stillToPay, MONTHS_SHORT, type Month,
} from "@/lib/earnings";
import { EarningsChart } from "../earnings/EarningsChart";
import { ProfitSection } from "../earnings/ProfitSection";
import { HBars, SplitBar, TrendLines, OWN } from "@/components/charts/Charts";

const Trend = ({ now, before, vs, partial }: { now: number; before: number; vs: string; partial?: boolean }) => {
  if (partial) return <span className="text-xs text-muted" data-testid="earnings-trend">Month in progress · {rm(before)} in {vs}</span>;
  const c = pctChange(now, before);
  if (!c) return <span className="text-xs text-muted" data-testid="earnings-trend">No earnings {vs} to compare</span>;
  return (
    <span className="text-xs text-muted" data-testid="earnings-trend">
      <span className={c.pct >= 0 ? "text-ok font-semibold" : "text-badtext font-semibold"}>{c.label}</span> vs {vs}
    </span>
  );
};

const Table = ({ rows, label }: { rows: Month[]; label: (m: Month) => string }) => (
  <details className="text-sm" data-testid="earnings-table">
    <summary className="cursor-pointer text-muted min-h-11 flex items-center">View as table</summary>
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted text-xs"><tr><th className="py-2 pr-3">Month</th><th className="py-2 pr-3 text-right">My jobs</th><th className="py-2 pr-3 text-right">Freelance</th><th className="py-2 text-right">Total</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.ym} className="border-t border-line"><td className="py-2 pr-3">{label(r)}</td><td className="py-2 pr-3 text-right">{rm(r.mine)}</td><td className="py-2 pr-3 text-right">{rm(r.freelance)}</td><td className="py-2 text-right font-semibold">{rm(r.total)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
);

export type EarningsSP = { view?: string; m?: string; y?: string; mode?: string };

export async function EarningsView({ sp }: { sp: EarningsSP }) {
  const view = sp.view === "year" ? "year" : "month";
  const nowYm = currentYm();
  const collect = await stillToCollect(); // already read by the page above: shared, not repeated
  const profit = sp.mode === "profit";
  const mq = profit ? "&mode=profit" : "";
  const sumOf = (r: { total: number; costs: number; expenses: number; profit: number }[]) => ({
    received: r.reduce((s, m) => s + m.total, 0), costs: r.reduce((s, m) => s + m.costs, 0),
    expenses: r.reduce((s, m) => s + m.expenses, 0), profit: r.reduce((s, m) => s + m.profit, 0),
  });
  const modes = (
    <div role="tablist" aria-label="What to show" className="grid grid-cols-2 gap-1 p-1 min-w-0 rounded-xl bg-surface2 border border-line">
      {([["received", "Received"], ["profit", "Profit"]] as const).map(([k, label]) => (
        <Link key={k} role="tab" aria-selected={(k === "profit") === profit} href={`/money?tab=earnings&view=${view}${sp.m && view === "month" ? `&m=${sp.m}` : ""}${sp.y && view === "year" ? `&y=${sp.y}` : ""}${k === "profit" ? "&mode=profit" : ""}`}
          data-testid={`earnings-mode-${k}`}
          className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${(k === "profit") === profit ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>
          {label}
        </Link>
      ))}
    </div>
  );
  const more = (
    <section className="card grid gap-1" aria-label="More">
      <Link href="/earnings/expenses" className="min-h-11 inline-flex items-center text-sm hover:underline underline-offset-2" data-testid="earnings-link-expenses">Expenses (gear, travel, software…)</Link>
      <Link href="/settings?advanced=1#accountant" className="min-h-11 inline-flex items-center text-sm hover:underline underline-offset-2" data-testid="earnings-link-accountant">For your accountant (CSV downloads)</Link>
    </section>
  );

  const tabs = (
    <div role="tablist" aria-label="Period" className="grid grid-cols-2 gap-1 p-1 min-w-0 rounded-xl bg-surface2 border border-line">
      {(["month", "year"] as const).map((v) => (
        <Link key={v} role="tab" aria-selected={view === v} href={`/money?tab=earnings&view=${v}${mq}`} data-testid={`earnings-tab-${v}`}
          className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${view === v ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>
          {v === "month" ? "Month" : "Year"}
        </Link>
      ))}
    </div>
  );

  const controls = <div className="grid grid-cols-2 gap-2" data-testid="earnings-controls">{tabs}{modes}</div>;

  const toCollect = (
    <section id="collect" className="card grid gap-2 scroll-mt-20" aria-label="Still to collect" data-testid="earnings-collect">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Still to collect</h2>
        <span className="font-bold text-amber" data-testid="earnings-collect-total">{rm(collect.total)}</span>
      </div>
      <div className="flex items-center justify-between gap-3 text-sm"><Link href="/money?tab=invoices" className="text-muted hover:text-fg underline-offset-2 hover:underline min-h-11 inline-flex items-center shrink-0 whitespace-nowrap">Invoices</Link><span className="text-right">{rm(collect.invoices)}{collect.overdue > 0 && <span className="text-badtext"> · {rm(collect.overdue)} overdue</span>}</span></div>
      <div className="flex items-center justify-between gap-3 text-sm"><Link href="/freelance?filter=unpaid" className="text-muted hover:text-fg underline-offset-2 hover:underline min-h-11 inline-flex items-center shrink-0 whitespace-nowrap">Freelance jobs</Link><span>{rm(collect.freelance)}</span></div>
    </section>
  );

  if (view === "month") {
    const ym = isYm(sp.m) ? sp.m : nowYm;
    const [rows, pRows, toPay] = await Promise.all([
      receivedByMonth(addMonths(ym, -6), ym), profit ? profitByMonth(addMonths(ym, -6), ym) : [], profit ? stillToPay() : { total: 0, count: 0 },
    ]);
    const cur = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const prevYm = addMonths(ym, -1);
    const nextYm = addMonths(ym, 1);
    return (
      <div className="grid gap-4 min-w-0">
        <h2 className="sr-only">Earnings</h2>
        {controls}
        <div className="flex items-center justify-between gap-2">
          <Link href={`/money?tab=earnings&view=month&m=${prevYm}${mq}`} aria-label="Previous month" className="btn btn-ghost min-w-11 !px-3" data-testid="earnings-prev">‹</Link>
          <h2 className="font-semibold" data-testid="earnings-period">{monthLabel(ym, true)}</h2>
          {ym < nowYm ? <Link href={`/money?tab=earnings&view=month&m=${nextYm}${mq}`} aria-label="Next month" className="btn btn-ghost min-w-11 !px-3" data-testid="earnings-next">›</Link> : <span className="min-w-11" />}
        </div>
        <section id="received" className="card grid gap-3 scroll-mt-20" aria-label="Received">
          <div className="grid gap-1">
            <div className="label !mb-0">Received</div>
            <div className="text-2xl font-bold" data-testid="earnings-received">{rm(cur.total)}</div>
            <Trend now={cur.total} before={prev.total} vs={monthLabel(prevYm)} partial={ym === nowYm} />
          </div>
          <EarningsChart key={ym} caption={`Money received, last 7 months to ${monthLabel(ym)}`} selected={ym}
          bars={rows.map((r) => ({ key: r.ym, label: monthLabel(r.ym), mine: r.mine, freelance: r.freelance }))} /></section>
        {profit && <ProfitSection rows={pRows} totals={sumOf(pRows.slice(-1))} selected={ym} periodLabel={monthLabel(ym, true)} caption={`Profit, last 7 months to ${monthLabel(ym)}`} toPay={toPay} />}
        {ym === nowYm && toCollect}
        <Table rows={rows} label={(r) => monthLabel(r.ym)} />
        {more}
      </div>
    );
  }

  const thisYear = Number(todayKL().slice(0, 4));
  const y = Number(sp.y) >= 2000 && Number(sp.y) <= thisYear ? Number(sp.y) : thisYear;
  const [two, sources, clientsTop, spend, pRows, toPay] = await Promise.all([
    receivedByMonth(`${y - 1}-01`, `${y}-12`), receivedBySource(y), receivedByClient(y), profit ? expensesByCategory(y) : [],
    profit ? profitByMonth(`${y}-01`, `${y}-12`) : [], profit ? stillToPay() : { total: 0, count: 0 },
  ]);
  const lastYr = two.slice(0, 12);
  const rows = two.slice(12);
  const cutoff = y === thisYear ? Number(nowYm.slice(5)) : 12;
  const sum = (r: Month[]) => r.slice(0, cutoff).reduce((s, m) => s + m.total, 0);
  const yearTotal = rows.reduce((s, m) => s + m.total, 0);
  const top = sources.slice(0, 4);
  const maxSrc = Math.max(1, ...top.map((s) => s.total));
  const vs = y === thisYear ? `${MONTHS_SHORT[0]}–${MONTHS_SHORT[cutoff - 1]} ${y - 1}` : String(y - 1);
  return (
    <div className="grid gap-4 min-w-0">
      <h2 className="sr-only">Earnings</h2>
      {controls}
      <div className="flex items-center justify-between gap-2">
        <Link href={`/money?tab=earnings&view=year&y=${y - 1}${mq}`} aria-label="Previous year" className="btn btn-ghost min-w-11 !px-3" data-testid="earnings-prev">‹</Link>
        <h2 className="font-semibold" data-testid="earnings-period">{y}</h2>
        {y < thisYear ? <Link href={`/money?tab=earnings&view=year&y=${y + 1}${mq}`} aria-label="Next year" className="btn btn-ghost min-w-11 !px-3" data-testid="earnings-next">›</Link> : <span className="min-w-11" />}
      </div>
      <section className="card grid gap-3" aria-label="Received">
        <div className="grid gap-1">
          <div className="label !mb-0">Received in {y}</div>
          <div className="text-2xl font-bold" data-testid="earnings-received">{rm(yearTotal)}</div>
          <Trend now={sum(rows)} before={sum(lastYr)} vs={vs} />
        </div>
        <EarningsChart key={y} caption={`Money received each month of ${y}`} selected={rows.findLast((r) => r.total > 0)?.ym ?? rows[0].ym}
        bars={rows.map((r) => ({ key: r.ym, label: monthLabel(r.ym), mine: r.mine, freelance: r.freelance }))} /></section>
      {profit && <ProfitSection rows={pRows} totals={sumOf(pRows)} periodLabel={String(y)} caption={`Profit each month of ${y}`} toPay={toPay} />}
      <section className="card grid gap-3" aria-label="Trend" data-testid="earnings-trend-card">
        <h2 className="font-semibold">This year vs last year</h2>
        <TrendLines yearLabel={String(y)} lastLabel={String(y - 1)} labels={MONTHS_SHORT}
          thisYear={rows.map((r, i) => (y === thisYear && i + 1 > cutoff ? null : r.total))} lastYear={lastYr.map((r) => r.total)} />
      </section>
      {yearTotal > 0 && (
        <section className="card grid gap-3" aria-label="Own and freelance" data-testid="earnings-split">
          <h2 className="font-semibold">My jobs vs freelance</h2>
          <SplitBar aLabel="My jobs" a={rows.reduce((s, m) => s + m.mine, 0)} bLabel="Freelance" b={rows.reduce((s, m) => s + m.freelance, 0)} />
        </section>
      )}
      {clientsTop.length > 0 && (
        <section className="card grid gap-3" aria-label="Income by client" data-testid="earnings-clients">
          <h2 className="font-semibold">Best clients</h2>
          <HBars testid="earnings-clients-bars" ariaLabel={`Money received per client in ${y}`}
            rows={clientsTop.map((c) => ({ label: c.name, value: c.total, text: rm(c.total), sub: `${c.jobs} job${c.jobs === 1 ? "" : "s"} · avg ${rm(Math.round(c.total / c.jobs))}` }))} />
        </section>
      )}
      {profit && spend.length > 0 && (
        <section className="card grid gap-3" aria-label="Spend by category" data-testid="earnings-spend">
          <h2 className="font-semibold">Where the money went</h2>
          <HBars testid="earnings-spend-bars" ariaLabel={`Expenses per category in ${y}`} rows={spend.map((c) => ({ label: c.name, value: c.total, text: rm(c.total), color: OWN }))} />
        </section>
      )}
      {top.length > 0 && (
        <section className="card grid gap-3" aria-label="Top sources" data-testid="earnings-sources">
          <h2 className="font-semibold">Where it came from</h2>
          <ul className="grid gap-3 list-none p-0 m-0">
            {top.map((s) => (
              <li key={s.name} className="grid gap-1">
                <div className="flex justify-between gap-3 text-sm"><span>{s.name}</span><span className="font-semibold">{rm(s.total)}</span></div>
                {s.jobs > 0 && <div className="text-xs text-muted -mt-0.5">{s.jobs} job{s.jobs === 1 ? "" : "s"} · avg {rm(Math.round(s.total / s.jobs))}</div>}
                <div className="h-2 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(s.total / maxSrc) * 100}%`, background: s.name === "Freelance" ? "var(--chart-a)" : "var(--chart-b)" }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {y === thisYear && toCollect}
      <Table rows={rows} label={(r) => monthLabel(r.ym)} />
      {more}
    </div>
  );
}
