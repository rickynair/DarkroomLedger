import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import { homeSummary } from "@/components/dashboard/data";
import { queryOne } from "@/lib/db";
import { Icon, ICON } from "@/components/icons";
import { fmtDate } from "./invoices/ui";
import { CalendarInboxLink } from "./calendar/InboxLink";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default async function Home() {
  await requireSession();
  const [s, brand] = await Promise.all([
    homeSummary(),
    queryOne<{ name: string; logo_len: number | null }>("select name, length(logo_data) as logo_len from business_profile where id = 1"),
  ]);
  const today = new Date(`${todayKL()}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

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

  return (
    <div className="grid gap-5 min-w-0">
      <header>
        {brand?.logo_len ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/business-logo?v=${brand.logo_len}`} alt={brand.name || "Your business logo"} data-testid="home-logo"
            className="h-14 w-auto max-w-[80%] object-contain object-left mb-3" />
        ) : null}
        <p className="text-sm text-muted" data-testid="home-date">{today}</p>
        <h1 className="page-title">Home</h1>
      </header>

      <section className="card grid gap-1" aria-label="This month" data-testid="home-summary">
        <div className="label !mb-0">Received this month</div>
        <div className="text-2xl font-bold" data-testid="stat-paid-month">{rm(s.received)}</div>
        {s.overdueCount > 0 ? (
          <Link href="/invoices?status=Overdue" className="text-sm text-badtext" data-testid="home-overdue">
            {rm(s.overdueAmount)} overdue · {plural(s.overdueCount, "invoice")} &rsaquo;
          </Link>
        ) : (
          <p className="text-sm text-muted">Nothing overdue.</p>
        )}
      </section>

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

      <Link href="/invoices/new" className="btn w-full" data-testid="new-invoice">New invoice</Link>
    </div>
  );
}
