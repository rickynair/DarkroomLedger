import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import { homeData } from "@/lib/home";
import { queryOne } from "@/lib/db";
import { Icon, ICON } from "@/components/icons";
import { fmtDate } from "./invoices/ui";
import { CalendarInboxLink } from "./calendar/InboxLink";

const TONE = { bad: "bg-[var(--hero-down)]", warn: "bg-amber", info: "bg-accent-solid" } as const;

/** Home = a short "needs you" list. Nothing needs you → an "all clear" card. */
export default async function Home() {
  await requireSession();
  const [h, brand] = await Promise.all([
    homeData(),
    queryOne<{ name: string; logo_len: number | null }>("select name, length(logo_data) as logo_len from business_profile where id = 1"),
  ]);
  const today = new Date(`${todayKL()}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const bizName = brand?.name?.trim() || "your studio";
  const n = h.nextShoot;
  const when = n ? (n.days === 0 ? "Today" : n.days === 1 ? "Tomorrow" : `In ${n.days} days`) : "";

  return (
    <div className="grid grid-cols-1 gap-4 min-w-0 max-w-2xl">
      <h1 className="sr-only">Home</h1>

      <header className="flex items-center gap-3" data-testid="home-summary">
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
      </header>

      {h.googleDisconnected && (
        <div role="alert" data-testid="home-google-banner" className="card border-bad grid gap-2">
          <p className="font-semibold text-badtext">Google Calendar is disconnected</p>
          <p className="text-sm text-muted">New jobs are not reaching your calendar and the inbox is not updating. Reconnecting takes a few seconds.</p>
          <a href="/api/google/start" className="btn w-full sm:w-fit" data-testid="home-google-reconnect">Reconnect</a>
        </div>
      )}

      <section className="grid gap-2" aria-label="Needs you" data-testid="home-needs">
        <h2 className="font-bold text-lg">Needs you</h2>
        {h.needs.length === 0 ? (
          <div className="card text-center py-8 grid gap-1 justify-items-center" data-testid="home-all-clear">
            <span className="text-ok"><Icon d={ICON.todo} size={32} /></span>
            <p className="font-semibold">All clear</p>
            <p className="text-sm text-muted">Nothing is overdue and no finished job is waiting for an invoice.</p>
          </div>
        ) : (
          <ul className="grid gap-2 list-none p-0 m-0">
            {h.needs.map((i) => (
              <li key={i.id}>
                <Link href={i.href} data-testid={`need-${i.id}`} className="card !py-3 flex items-center gap-3 min-h-14 hover:bg-surface2">
                  <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${TONE[i.tone]}`} />
                  <span className="grid min-w-0 grow"><span className="font-semibold truncate">{i.label}</span><span className="text-xs text-muted truncate">{i.detail}</span></span>
                  <span className="text-muted shrink-0" aria-hidden="true">&rsaquo;</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid gap-1" aria-label="Next shoot" data-testid="home-next">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Next shoot</h2>
        {n ? (
          <Link href={n.href} className="grid gap-0.5 min-h-11" data-testid="home-next-link">
            <span className="font-semibold">{n.title}</span>
            <span className="text-sm text-muted">{when} · {fmtDate(n.date)}{n.time ? ` · ${n.time}` : ""}{n.who ? ` · ${n.who}` : ""} · {n.kind === "own" ? "Own" : "Freelance"}</span>
          </Link>
        ) : <p className="text-sm text-muted" data-testid="home-next-none">No shoots coming up.</p>}
      </section>

      <Link href="/money" className="card flex items-center justify-between gap-3 min-h-14 hover:bg-surface2" data-testid="home-month">
        <span className="text-sm text-muted">Received in {h.monthLabel}</span>
        <span className="font-bold" data-testid="stat-paid-month">{rm(h.monthReceived)}</span>
      </Link>

      <CalendarInboxLink />

      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Quick actions">
        <Link href="/jobs/new" data-testid="act-job" className="btn">Add job</Link>
        <Link href="/invoices/new" data-testid="new-invoice" className="btn btn-ghost">New invoice</Link>
      </div>
    </div>
  );
}
