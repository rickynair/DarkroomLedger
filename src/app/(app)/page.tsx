import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import { homeData, homeMonth } from "@/lib/home";
import { queryOne } from "@/lib/db";
import { Icon, ICON } from "@/components/icons";
import { AddJobLink } from "@/components/home/AddJob";
import { HomeChase } from "@/components/home/HomeChase";
import { MonthCalendar } from "@/components/home/MonthCalendar";
import { NeedsPanel } from "@/components/home/NeedsPanel";
import { ShootRing } from "@/components/home/ShootRing";
import { fmtDate } from "./invoices/ui";
import { CalendarInboxLink } from "./calendar/InboxLink";

const TONE = { bad: "bg-[var(--hero-down)]", warn: "bg-amber", info: "bg-accent-solid" } as const;
const MONTH = /^(19|20)\d\d-(0[1-9]|1[0-2])$/;
const arrow = "min-h-11 min-w-11 grid place-items-center rounded-lg text-xl text-muted hover:text-fg hover:bg-surface2";
const shiftMonth = (ym: string, by: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** What needs doing and this month's shoots at a glance. */
export default async function Home({ searchParams }: { searchParams: Promise<{ m?: string | string[] }> }) {
  await requireSession();
  const { m } = await searchParams;
  const todayIso = todayKL();
  const thisMonth = todayIso.slice(0, 7);
  const ym = typeof m === "string" && MONTH.test(m) ? m : thisMonth;
  const [h, shoots, brand] = await Promise.all([
    homeData(),
    homeMonth(ym),
    queryOne<{ name: string; logo_len: number | null }>("select name, length(logo_data) as logo_len from business_profile where id = 1"),
  ]);
  const today = new Date(`${todayIso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const bizName = brand?.name?.trim() || "your studio";
  const n = h.nextShoot;
  const when = n ? (n.days === 0 ? "Today" : n.days === 1 ? "Tomorrow" : `In ${n.days} days`) : "";
  const freelance = shoots.filter((s) => s.kind === "freelance").length;
  const monthTitle = new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const monthHref = (v: string) => (v === thisMonth ? "/" : `/?m=${v}`);

  return (
    <div className="grid grid-cols-1 gap-3 min-w-0">
      <h1 className="sr-only">Home</h1>

      <header className="parallax-head flex items-center gap-3" data-testid="home-summary">
        <span className="size-12 rounded-full overflow-hidden grid place-items-center shrink-0 bg-accent-solid text-[color:var(--on-accent)] font-bold text-lg">
          {brand?.logo_len ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/business-logo?v=${brand.logo_len}`} alt={brand.name || "Your business logo"} data-testid="home-logo" className="size-full object-cover" />
          ) : (bizName[0] ?? "D").toUpperCase()}
        </span>
        <div className="min-w-0 grow">
          <p className="font-bold text-lg truncate">{bizName}</p>
          <p className="text-xs text-muted" data-testid="home-date">{today}</p>
        </div>
        {/* On top, so it is in reach without scrolling. From md up the sidebar holds Add job. Hidden by the wrapper: .btn sets its own display. */}
        <div className="shrink-0 md:hidden"><AddJobLink testid="act-job" className="btn"><Icon d={ICON.plus} size={18} /> Add job</AddJobLink></div>
      </header>

      {h.googleDisconnected && (
        <div role="alert" data-testid="home-google-banner" className="card border-bad grid gap-2">
          <p className="font-semibold text-badtext">Google Calendar is disconnected</p>
          <p className="text-sm text-muted">New jobs are not reaching your calendar and the inbox is not updating. Reconnecting takes a few seconds.</p>
          <a href="/api/google/start" className="btn w-full sm:w-fit" data-testid="home-google-reconnect">Reconnect</a>
        </div>
      )}

      {/* Below xl: one column in this order, what needs doing first. At xl: ring and small rows | calendar | needs you. */}
      <div className="grid grid-cols-1 gap-3 items-start xl:gap-x-4 xl:grid-cols-[14rem_minmax(0,1fr)_15rem] xl:grid-rows-[repeat(5,auto)_1fr]">
        <section className="min-w-0 xl:col-start-3 xl:row-start-1 xl:row-span-6" aria-label="Needs you" data-testid="home-needs">
          {h.needs.length === 0 ? (
            <div className="min-h-14 px-4 py-2 flex items-center gap-3 rounded-[1.15rem] bg-surface border border-line" data-testid="home-all-clear">
              <span className="text-ok shrink-0"><Icon d={ICON.todo} /></span>
              <span className="grid min-w-0"><span className="font-semibold">All clear</span><span className="text-xs text-muted">Nothing is waiting for you.</span></span>
            </div>
          ) : (
            <NeedsPanel count={h.needs.length}>
              <ul className="grid gap-2 list-none p-0 m-0">
                {h.needs.map((i) => (
                  <li key={i.id} className="grid gap-1">
                    <Link href={i.href} data-testid={`need-${i.id}`} className="card !py-3 flex items-center gap-3 min-h-14 hover:bg-surface2">
                      <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${TONE[i.tone]}`} />
                      <span className="grid min-w-0 grow"><span className="font-semibold truncate xl:whitespace-normal">{i.label}</span><span className="text-xs text-muted truncate xl:whitespace-normal">{i.detail}</span></span>
                      <span className="text-muted shrink-0" aria-hidden="true">&rsaquo;</span>
                    </Link>
                    {i.chase && <HomeChase chase={i.chase} />}
                  </li>
                ))}
              </ul>
            </NeedsPanel>
          )}
        </section>

        <section aria-label="Shoots this month" data-testid="home-month-card" className="grid gap-3 min-w-0 bg-surface border border-line rounded-[1.15rem] px-2 py-3 md:p-4 xl:contents">
          <div className="grid gap-2 min-w-0 xl:col-start-1 xl:row-start-1 xl:bg-surface xl:border xl:border-line xl:rounded-[1.15rem] xl:p-2 xl:pb-4">
            <div className="flex items-center justify-between gap-1">
              <Link href={monthHref(shiftMonth(ym, -1))} scroll={false} aria-label="Previous month" data-testid="month-prev" className={arrow}>&lsaquo;</Link>
              <h2 className="text-base xl:text-sm font-semibold text-center min-w-0" data-testid="month-title">{monthTitle}</h2>
              <Link href={monthHref(shiftMonth(ym, 1))} scroll={false} aria-label="Next month" data-testid="month-next" className={arrow}>&rsaquo;</Link>
            </div>
            {ym !== thisMonth && <Link href="/" scroll={false} data-testid="month-this" className="justify-self-center min-h-11 inline-flex items-center px-3 text-sm text-amber underline">This month</Link>}
            <ShootRing freelance={freelance} own={shoots.length - freelance} />
          </div>
          <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-6 xl:bg-surface xl:border xl:border-line xl:rounded-[1.15rem] xl:p-3">
            <MonthCalendar key={ym} ym={ym} today={todayIso} shoots={shoots} />
          </div>
        </section>

        <section className="card !py-3 min-w-0 xl:col-start-1 xl:row-start-2" aria-label="Next shoot" data-testid="home-next">
          {n ? (
            <Link href={n.href} className="grid gap-0.5 min-h-11" data-testid="home-next-link">
              <span className="font-semibold">Next: {n.title}</span>
              <span className="text-sm text-muted">{when} · {fmtDate(n.date)}{n.time ? ` · ${n.time}` : ""}{n.who ? ` · ${n.who}` : ""} · {n.kind === "own" ? "Own" : "Freelance"}</span>
            </Link>
          ) : <p className="text-sm text-muted" data-testid="home-next-none">No shoots coming up.</p>}
        </section>

        <Link href="/money" className="card flex flex-wrap items-center justify-between gap-x-3 min-h-14 hover:bg-surface2 xl:col-start-1 xl:row-start-3" data-testid="home-month">
          <span className="text-sm text-muted">Received in {h.monthLabel}</span>
          <span className="font-bold tabular-nums" data-testid="stat-paid-month">{rm(h.monthReceived)}</span>
        </Link>

        <div className="grid min-w-0 empty:hidden xl:col-start-1 xl:row-start-4">
          <CalendarInboxLink />
        </div>

        <div className="grid justify-items-center gap-2 xl:col-start-1 xl:row-start-5">
          <Link href="/invoices/new" data-testid="new-invoice" className="min-h-11 px-3 inline-flex items-center text-sm text-amber underline">New invoice</Link>
        </div>
      </div>
    </div>
  );
}
