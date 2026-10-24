import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import { homeSummary } from "@/components/dashboard/data";
import { dashboardData } from "@/lib/dashboard";
import { queryOne } from "@/lib/db";
import { Icon, ICON } from "@/components/icons";
import { fmtDate } from "./invoices/ui";
import { CalendarInboxLink } from "./calendar/InboxLink";
import { BigAmount, CashBar, AgeingBars, GoalCard } from "@/components/dashboard/HomeCharts";
import { TargetForm } from "./TargetForm";
import { todoSummary } from "@/lib/crm";
import { TaskRows } from "@/components/crm/Tasks";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default async function Home({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const yearView = sp.range === "year";
  const [s, d, todo, brand] = await Promise.all([
    homeSummary(),
    dashboardData(),
    todoSummary(),
    queryOne<{ name: string; logo_len: number | null }>("select name, length(logo_data) as logo_len from business_profile where id = 1"),
  ]);
  const today = new Date(`${todayKL()}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const bizName = brand?.name?.trim() || "your studio";
  const heroAmount = yearView ? d.year.received : s.received;
  const heroChange = yearView ? d.yearChange : d.money.change;
  const heroVs = yearView ? "vs same time last year" : "vs last month";

  const tiles: { href: string; id: string; label: string; icon: string; line: string; badge?: number; badgeLabel?: string }[] = [
    { href: "/bookings", id: "bookings", label: "Bookings", icon: ICON.bookings,
      line: (s.bookingsNext ? `Next: ${fmtDate(s.bookingsNext.date)}` : s.bookingsActive ? `${plural(s.bookingsActive, "active job")}` : "No active jobs") + (s.awaitingDelivery ? ` · ${s.awaitingDelivery} to deliver` : ""),
      badge: s.bookingsLate + s.followUpsDue, badgeLabel: s.followUpsDue ? "need attention" : "late deliveries" },
    { href: "/earnings", id: "earnings", label: "Earnings", icon: ICON.earnings, line: `${rm(s.received)} this month` },
    { href: "/invoices", id: "invoices", label: "Invoices", icon: ICON.invoices,
      line: s.invoicesOpen ? `${plural(s.invoicesOpen, "unpaid invoice")}` : "All paid up", badge: s.overdueCount, badgeLabel: "overdue" },
    { href: "/quotes", id: "quotes", label: "Quotations", icon: ICON.quotes, line: s.quotesWaiting ? `${s.quotesWaiting} awaiting reply` : "Nothing waiting" },
    { href: "/clients", id: "clients", label: "Clients", icon: ICON.clients, line: plural(s.clients, "client") },
    { href: "/catalog", id: "services", label: "Services", icon: ICON.services, line: s.services ? `${s.services} packages & services` : "Add your first service" },
  ];
  const actions = [
    { href: "/bookings/new", label: "Booking", full: "New booking", icon: ICON.bookings, id: "act-booking" },
    { href: "/invoices/new", label: "Invoice", full: "New invoice", icon: ICON.invoices, id: "new-invoice" },
    { href: "/earnings/expenses", label: "Expense", full: "Add expense", icon: ICON.expense, id: "act-expense" },
    { href: "/tasks", label: "To-do", full: "Open to-do list", icon: ICON.todo, id: "act-todo" },
  ];
  const pill = (on: boolean) => `px-4 min-h-9 inline-flex items-center rounded-full text-sm font-semibold ${on ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-[color:var(--hero-muted)]"}`;

  return (
    <div className="grid grid-cols-1 gap-5 min-w-0">
      <h1 className="sr-only">Home</h1>

      <div className="min-w-0">
        <section aria-label="Overview" data-testid="home-summary"
          className="rounded-[2rem] px-5 pt-5 pb-14 grid grid-cols-1 gap-5 min-w-0 bg-[var(--hero-bg)] text-[color:var(--hero-fg)]">
          <div className="flex items-center gap-3">
            <span className="size-12 rounded-full overflow-hidden grid place-items-center shrink-0 bg-accent-solid text-[color:var(--on-accent)] font-bold text-lg">
              {brand?.logo_len ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/business-logo?v=${brand.logo_len}`} alt={brand.name || "Your business logo"} data-testid="home-logo" className="size-full object-cover" />
              ) : (bizName[0] ?? "D").toUpperCase()}
            </span>
            <div className="min-w-0 grow">
              <p className="text-sm text-[color:var(--hero-muted)]">Welcome back</p>
              <p className="font-bold text-lg truncate">{bizName}</p>
              <p className="text-xs text-[color:var(--hero-muted)]" data-testid="home-date">{today}</p>
            </div>
            <Link href="/reminders" aria-label={s.nudges ? `${s.nudges} reminders to send` : "Reminders"} data-testid="home-bell"
              className="relative size-11 rounded-full grid place-items-center shrink-0 bg-[var(--hero-chip)]">
              <Icon d={ICON.bell} />
              {s.nudges > 0 && <span aria-hidden="true" className="absolute top-2.5 right-3 size-2.5 rounded-full bg-[var(--hero-down)]" />}
            </Link>
          </div>

          <div role="group" aria-label="Period" className="justify-self-center inline-flex p-1 rounded-full bg-[var(--hero-chip)]">
            <Link href="/" className={pill(!yearView)} aria-current={!yearView ? "true" : undefined} data-testid="range-month">This month</Link>
            <Link href="/?range=year" className={pill(yearView)} aria-current={yearView ? "true" : undefined} data-testid="range-year">This year</Link>
          </div>

          <div className="grid grid-cols-1 gap-1.5 justify-items-center text-center min-w-0">
            <p className="text-sm text-[color:var(--hero-muted)]">{yearView ? `Received in ${d.year.year}` : "Received this month"}</p>
            <div className="text-[clamp(1.75rem,9.5vw,3rem)] max-w-full font-bold tracking-tight" data-testid={yearView ? "stat-paid-year" : "stat-paid-month"}><BigAmount value={heroAmount} decClass="opacity-45" /></div>
            {heroChange ? (
              <p className="text-sm inline-flex items-center gap-1" style={{ color: heroChange.pct >= 0 ? "var(--hero-up)" : "var(--hero-down)" }} data-testid="home-change">
                <Icon d={heroChange.pct >= 0 ? ICON.up : ICON.down} size={14} /> {heroChange.label} <span className="text-[color:var(--hero-muted)]">{heroVs}</span>
              </p>
            ) : <p className="text-sm text-[color:var(--hero-muted)]">Nothing to compare yet</p>}
            {s.overdueCount > 0 ? (
              <Link href="/invoices?status=Overdue" className="text-sm min-h-11 inline-flex items-center" style={{ color: "var(--hero-down)" }} data-testid="home-overdue">
                {rm(s.overdueAmount)} overdue · {plural(s.overdueCount, "invoice")} &rsaquo;
              </Link>
            ) : (
              <p className="text-sm text-[color:var(--hero-muted)]">Nothing overdue.</p>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Quick actions">
            {actions.map((a) => (
              <Link key={a.id} href={a.href} data-testid={a.id} aria-label={a.full} className="grid gap-2 justify-items-center text-center min-h-11">
                <span className="size-14 rounded-full grid place-items-center bg-accent-solid text-[color:var(--on-accent)]"><Icon d={a.icon} size={24} /></span>
                <span className="text-xs font-semibold leading-tight">{a.label}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="card -mt-9 mx-3 relative shadow-md grid grid-cols-1 gap-3 min-w-0" aria-label="Yearly goal" data-testid="home-goal">
          <GoalCard {...d.year} icon={<Icon d={ICON.target} />} />
          <TargetForm current={d.year.target} />
        </section>
      </div>

      <section className="grid grid-cols-1 gap-2 min-w-0" aria-label="Recent activity" data-testid="home-activity">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="font-bold text-lg">Recent activity</h2>
          <Link href="/earnings" className="text-sm text-muted min-h-11 inline-flex items-center" data-testid="home-activity-all">See all</Link>
        </div>
        {d.activity.length === 0 ? <p className="card text-sm text-muted">No payments or expenses yet.</p> : (
          <ul className="grid gap-2 list-none p-0 m-0">
            {d.activity.map((a, i) => (
              <li key={i}>
                <Link href={a.href} className="card !rounded-3xl flex items-center gap-3 min-h-16 hover:bg-surface2" data-testid={`activity-${a.kind}`}>
                  <span aria-hidden="true" className={`size-11 rounded-full grid place-items-center shrink-0 font-bold text-sm ${a.kind === "in" ? "bg-accent-solid text-[color:var(--on-accent)]" : "bg-surface2 text-muted"}`}>
                    {a.kind === "in" ? a.initials : <Icon d={ICON.expense} size={20} />}
                  </span>
                  <span className="grid min-w-0 grow"><span className="font-semibold truncate">{a.title}</span><span className="text-xs text-muted truncate">{a.sub}</span></span>
                  <span className={`font-bold shrink-0 ${a.kind === "in" ? "text-ok" : ""}`}>{a.kind === "in" ? "+" : "\u2212"}<BigAmount value={a.amount} decClass="opacity-50" /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid gap-2" aria-label="Today" data-testid="home-today">
        <div className="font-bold text-base">Today</div>
        {d.today.length === 0 ? <p className="text-sm text-muted">No shoots today.</p> : (
          <ul className="grid gap-2 list-none p-0 m-0">
            {d.today.map((w, i) => (
              <li key={i}>
                <Link href={w.href} className="flex items-center gap-3 min-h-11">
                  <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${w.kind === "own" ? "bg-badtext" : "bg-amber"}`} />
                  <span className="grid min-w-0">
                    <span className="font-semibold truncate">{w.title}</span>
                    <span className="text-xs text-muted truncate">{w.time || "All day"}{w.who ? ` · ${w.who}` : ""}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {(d.freelance.toHandOver > 0 || s.nudges > 0) && (
          <p className="text-xs text-muted">{[d.freelance.toHandOver ? `${d.freelance.toHandOver} freelance photos to hand over` : "", s.nudges ? `${plural(s.nudges, "reminder")} to send` : ""].filter(Boolean).join(" · ")}</p>
        )}
      </section>

      <section className="card grid gap-2" aria-label="To do" data-testid="home-todo">
        <div className="flex items-center justify-between gap-3">
          <div className="font-bold text-base">To do</div>
          <Link href="/tasks" className="text-sm text-amber min-h-11 inline-flex items-center" data-testid="home-todo-link">{todo.openCount ? `All ${todo.openCount} ›` : "Add one ›"}</Link>
        </div>
        {todo.tasks.length === 0 && todo.dates.length === 0 ? <p className="text-sm text-muted">Nothing due.</p> : <TaskRows tasks={todo.tasks} empty="" />}
        {todo.dates.length > 0 && (
          <ul className="grid gap-1 list-none p-0 m-0" data-testid="home-dates">
            {todo.dates.slice(0, 3).map((x) => (
              <li key={x.id}><Link href={`/clients/${x.clientId}`} className="text-sm flex justify-between gap-3 min-h-11 items-center"><span className="truncate">🎂 {x.clientName} · {x.label}</span><span className="text-muted shrink-0">{x.inDays === 0 ? "Today" : `in ${x.inDays}d`}</span></Link></li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid gap-2" aria-label="This week" data-testid="home-week">
        <div className="font-bold text-base">This week</div>
        {d.week.length === 0 ? <p className="text-sm text-muted">No shoots in the next 7 days.</p> : (
          <ul className="grid gap-2">
            {d.week.map((w, i) => (
              <li key={i}>
                <Link href={w.href} className="flex items-center gap-3 min-h-11">
                  <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${w.kind === "own" ? "bg-badtext" : "bg-amber"}`} />
                  <span className="grid min-w-0">
                    <span className="font-semibold truncate">{w.title}</span>
                    <span className="text-xs text-muted truncate">{fmtDate(w.date)}{w.time ? ` · ${w.time}` : ""}{w.who ? ` · ${w.who}` : ""} · {w.kind === "own" ? "Own" : "Freelance"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid gap-3" aria-label="Money" data-testid="home-money">
        <div className="font-bold text-base">Money</div>
        <p className="text-sm">Last month {rm(d.money.lastMonth)}{d.money.change ? ` · this month ${d.money.change.label}` : ""}</p>
        <p className="text-sm" data-testid="home-to-collect">{d.money.toCollect > 0 ? `${rm(d.money.toCollect)} still to collect` : "Nothing waiting to be collected."}</p>
        <CashBar received={d.year.received} owed={d.money.toCollect} />
      </section>

      {d.ageing.some((b) => b.amount > 0) && (
        <section className="card grid gap-2" aria-label="Who owes you" data-testid="home-ageing">
          <div className="font-bold text-base">Unpaid invoices</div>
          <AgeingBars buckets={d.ageing} />
          <Link href="/reminders" className="text-sm text-amber min-h-11 inline-flex items-center">Chase on WhatsApp &rsaquo;</Link>
        </section>
      )}

      <section className="card grid gap-2" aria-label="Pipeline" data-testid="home-pipeline">
        <div className="font-bold text-base">Pipeline</div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {d.pipeline.map((p) => (
            <Link key={p.status} href={`/bookings?status=${p.status}`} className="grid gap-0.5 min-h-11" data-testid={`pipe-${p.status}`}>
              <span className="text-xl font-bold">{p.count}</span>
              <span className="text-xs text-muted">{p.label}</span>
            </Link>
          ))}
        </div>
      </section>

      <Link href="/bookings?tab=freelance" className="card grid gap-1 hover:bg-surface2" data-testid="home-freelance">
        <span className="font-bold text-base">Freelance</span>
        <span className="text-sm">{plural(d.freelance.upcoming, "upcoming job")}{d.freelance.unpaidCount ? ` · ${rm(d.freelance.unpaidTotal)} unpaid (${d.freelance.unpaidCount})` : ""}</span>
        {(d.freelance.toInvoice > 0 || d.freelance.toHandOver > 0) && (
          <span className="text-xs text-muted">{[d.freelance.toInvoice ? `${d.freelance.toInvoice} to invoice` : "", d.freelance.toHandOver ? `${d.freelance.toHandOver} photos to hand over` : ""].filter(Boolean).join(" · ")}</span>
        )}
      </Link>

      <Link href="/reminders" data-testid="home-nudge" className="card flex items-center justify-between gap-3 min-h-14 hover:bg-surface2">
        <span className="grid">
          <span className="font-semibold">Needs a nudge</span>
          <span className="text-xs text-muted">{s.nudges ? `${plural(s.nudges, "reminder")} ready to send on WhatsApp` : "You're all caught up"}</span>
        </span>
        {s.nudges > 0 ? (
          <span data-testid="home-nudge-badge" aria-label={`${s.nudges} to nudge`}
            className="min-w-6 h-6 px-1.5 rounded-full bg-accent-solid text-[color:var(--on-accent)] text-xs font-bold grid place-items-center">{s.nudges}</span>
        ) : <span className="text-muted" aria-hidden="true">&rsaquo;</span>}
      </Link>

      <CalendarInboxLink />

      <nav aria-label="Modules" className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <Link key={t.id} href={t.href} data-testid={`tile-${t.id}`} className="card relative grid gap-2 content-start min-h-28 hover:bg-surface2">
            <span className="text-amber"><Icon d={t.icon} size={24} /></span>
            <span className="font-semibold">{t.label}</span>
            <span className="text-xs text-muted leading-snug">{t.line}</span>
            {!!t.badge && t.badge > 0 && (
              <span data-testid={`tile-${t.id}-badge`} aria-label={`${t.badge} ${t.badgeLabel}`}
                className="absolute top-3 right-3 min-w-6 h-6 px-1.5 rounded-full bg-accent-solid text-[color:var(--on-accent)] text-xs font-bold grid place-items-center">{t.badge}</span>
            )}
          </Link>
        ))}
      </nav>

    </div>
  );
}
