import { query } from "./db";
import { todayKL } from "./dates";
import { listDocuments } from "./documents";
import { receivedByMonth } from "./earnings";
import { GIG_HAS_LIVE_INVOICE } from "./gigs";
import { appOrigin, googleConfigured } from "./google/config";
import { getMsgBiz, invoiceNudge } from "./reminders";
import { sharePath } from "./share";
import { reachPhone, waLink } from "./whatsapp";
import { getConnection } from "./google/client";

/** `chase` sits under an overdue invoice row: WhatsApp when there is a number, else where to add one. */
export type Chase = { documentId: number; stageId: number | null; gigId: number | null; waHref: string | null; addPhoneHref: string };
export type NeedItem = { id: string; label: string; detail: string; href: string; tone: "bad" | "warn" | "info"; chase?: Chase };
export type NextShoot = { date: string; title: string; who: string; time: string; href: string; kind: "own" | "freelance"; days: number };
export type HomeData = {
  googleDisconnected: boolean;
  needs: NeedItem[];
  nextShoot: NextShoot | null;
  monthReceived: number;
  monthLabel: string;
  overdueTotal: number;
  overdueCount: number;
};

const rmFmt = (n: number) => `RM ${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const MAX_ROWS = 4;

/** Everything Home shows. Invoices are read ONCE (listDocuments) and every invoice figure comes from that one result;
 *  the rest are small, separate SQL queries. */
export async function homeData(): Promise<HomeData> {
  const today = todayKL();
  const ym = today.slice(0, 7);
  const [invoices, quotes, biz, origin, conn, ownDone, gigDone, enquiries, next, month, late] = await Promise.all([
    listDocuments({ type: "invoice" }),
    listDocuments({ type: "quote" }),
    getMsgBiz(),
    appOrigin(),
    googleConfigured() ? getConnection() : Promise.resolve(null),
    // Own jobs that are finished (every dated shoot day has passed) and have no live invoice yet.
    query<{ id: number; title: string; client: string | null; last_date: string }>(
      `select b.id, b.title, c.name client, max(e.event_date)::text last_date
       from bookings b join booking_events e on e.booking_id = b.id and e.event_date is not null
       left join clients c on c.id = b.client_id
       where b.status not in ('cancelled','enquiry')
         and not exists (select 1 from documents d where d.booking_id = b.id and d.doc_type = 'invoice' and d.status <> 'void')
       group by b.id, c.name having max(e.event_date) < $1 order by max(e.event_date) desc`, [today]),
    query<{ id: number; name: string; owner_name: string; shoot_date: string }>(
      `select g.id, g.name, g.owner_name, g.shoot_date::text from freelance_gigs g
       where not g.paid and g.shoot_date < $1 and not ${GIG_HAS_LIVE_INVOICE}
         and not exists (select 1 from documents d where d.gig_id = g.id and d.doc_type = 'invoice' and d.status = 'draft')
       order by g.shoot_date desc`, [today]),
    query<{ id: number; title: string; client: string | null; follow_up_date: string | null }>(
      `select b.id, b.title, c.name client, b.follow_up_date::text from bookings b left join clients c on c.id = b.client_id
       where b.status = 'enquiry' order by b.created_at desc, b.id desc`),
    query<{ kind: "own" | "freelance"; id: number; title: string; who: string; d: string; t: string }>(
      `select * from (
         select 'own' kind, b.id, b.title, coalesce(c.name,'') who, e.event_date::text d, coalesce(to_char(e.start_time,'HH24:MI'),'') t
         from booking_events e join bookings b on b.id = e.booking_id left join clients c on c.id = b.client_id
         where e.event_date >= $1 and b.status in ('confirmed','shot','editing')
         union all
         select 'freelance', g.id, g.name, g.owner_name, g.shoot_date::text, coalesce(to_char(g.start_time,'HH24:MI'), g.shoot_time, '')
         from freelance_gigs g where g.shoot_date >= $1
       ) x order by d, t limit 1`, [today]),
    receivedByMonth(ym, ym),
    query<{ n: string }>("select count(*)::text n from bookings where status in ('shot','editing') and due_date < $1", [today]),
  ]);

  const open = invoices.filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0);
  const overdue = open.filter((r) => r.status === "Overdue").sort((a, b) => (a.nextDue ?? "").localeCompare(b.nextDue ?? ""));
  const overdueTotal = overdue.reduce((s, r) => s + r.balance, 0);

  const needs: NeedItem[] = [];
  const shown = overdue.slice(0, MAX_ROWS);
  const gigIds = shown.flatMap((r) => (r.gigId ? [r.gigId] : []));
  const contacts = gigIds.length
    ? await query<{ id: number; client_id: number | null; owner_contact: string }>("select id, client_id, owner_contact from freelance_gigs where id = any($1::int[])", [gigIds])
    : [];
  for (const r of shown) {
    // A freelance job's contact counts only for that job's own client.
    const gig = contacts.find((g) => g.id === r.gigId && g.client_id === r.clientId);
    const n = invoiceNudge(r, biz, today);
    needs.push({
      id: `inv-${r.id}`, label: `${r.number} is overdue`, detail: `${r.clientName || "No client"} · ${rmFmt(r.balance)} to collect`, href: `/invoices/${r.id}`, tone: "bad",
      chase: {
        documentId: r.id, stageId: n.stageId, gigId: gig?.id ?? null,
        waHref: waLink(reachPhone(r.clientPhone, gig?.owner_contact), `${n.text}\n\nInvoice: ${origin}${sharePath(r.id)}`),
        addPhoneHref: r.clientId ? `/clients/${r.clientId}` : `/invoices/${r.id}`,
      },
    });
  }
  if (overdue.length > MAX_ROWS)
    needs.push({ id: "inv-more", label: `${overdue.length - MAX_ROWS} more overdue invoices`, detail: `${rmFmt(overdueTotal)} overdue in total`, href: "/money?tab=invoices&status=Overdue", tone: "bad" });

  // Accepted and not yet converted (converting changes the status).
  const accepted = quotes.filter((q) => q.storedStatus === "accepted");
  for (const q of accepted.slice(0, MAX_ROWS))
    needs.push({ id: `quo-${q.id}`, label: `${q.number} accepted: send the deposit invoice`, detail: `${q.clientName || "No client"} · ${rmFmt(q.total)}`, href: `/quotes/${q.id}`, tone: "warn" });
  if (accepted.length > MAX_ROWS)
    needs.push({ id: "quo-more", label: `${accepted.length - MAX_ROWS} more accepted quotes`, detail: "Waiting for an invoice", href: "/money?tab=quotes", tone: "warn" });

  const toInvoice = [
    ...ownDone.map((r) => ({ kind: "own" as const, id: r.id, key: `own-${r.id}`, title: r.title, who: r.client ?? "", href: `/own/${r.id}`, date: r.last_date })),
    ...gigDone.map((r) => ({ kind: "freelance" as const, id: r.id, key: `gig-${r.id}`, title: r.name, who: r.owner_name, href: `/freelance/${r.id}`, date: r.shoot_date })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  for (const j of toInvoice.slice(0, MAX_ROWS))
    needs.push({ id: `todo-${j.key}`, label: `Invoice ${j.title}`, detail: `${j.who ? `${j.who} · ` : ""}shoot finished, no invoice yet`, href: j.href, tone: "warn" });
  // One overflow row per section, so no job is hidden now that there is no combined list.
  for (const [kind, section, tab] of [["freelance", "Freelance", "waiting"], ["own", "Own jobs", "progress"]] as const) {
    const n = toInvoice.slice(MAX_ROWS).filter((j) => j.kind === kind).length;
    if (n) needs.push({ id: `todo-more-${kind}`, label: `${n} more finished ${kind === "own" ? "own" : "freelance"} job${n === 1 ? "" : "s"} to invoice`, detail: `See all in ${section}`, href: `/${kind}?tab=${tab}`, tone: "warn" });
  }

  const lateN = Number(late[0]?.n ?? 0);
  if (lateN) needs.push({ id: "deliveries", label: `${plural(lateN, "delivery")} overdue`.replace("deliverys", "deliveries"), detail: "Photos promised to clients are late", href: "/own?tab=progress", tone: "bad" });

  if (enquiries.length) {
    const due = enquiries.filter((e) => e.follow_up_date && e.follow_up_date <= today).length;
    needs.push({
      id: "enquiries", label: `${plural(enquiries.length, "new enquiry")}`.replace("enquirys", "enquiries"),
      detail: due ? `${plural(due, "follow-up")} due` : "Reply and confirm the date",
      href: enquiries.length === 1 ? `/own/${enquiries[0].id}` : "/bookings/board", tone: "info",
    });
  }

  const n = next[0];
  const days = n ? Math.round((Date.parse(`${n.d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : 0;
  return {
    googleDisconnected: !!conn?.needsReconnect,
    needs,
    nextShoot: n ? { date: n.d, title: n.title, who: n.who, time: n.t, href: `/${n.kind}/${n.id}`, kind: n.kind, days } : null,
    monthReceived: month[0]?.total ?? 0,
    monthLabel: new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
    overdueTotal, overdueCount: overdue.length,
  };
}

export type MonthShoot = { kind: "own" | "freelance"; id: number; date: string; time: string; title: string; who: string; href: string };

/** Every shoot in one month (`ym` = YYYY-MM): freelance jobs, plus one per own job per shoot day
 *  (enquiries and cancelled jobs are not shoots). Sorted by date, then time. */
export async function homeMonth(ym: string): Promise<MonthShoot[]> {
  const rows = await query<Omit<MonthShoot, "href">>(
    `select * from (
       select 'own' kind, b.id, e.event_date::text date, coalesce(to_char(min(e.start_time),'HH24:MI'), max(e.time_of_day), '') "time", b.title, coalesce(c.name,'') who
       from booking_events e join bookings b on b.id = e.booking_id left join clients c on c.id = b.client_id
       where e.event_date >= $1::date and e.event_date < $1::date + interval '1 month' and b.status not in ('enquiry','cancelled')
       group by b.id, c.name, e.event_date
       union all
       select 'freelance', g.id, g.shoot_date::text, coalesce(to_char(g.start_time,'HH24:MI'), g.shoot_time, ''), g.name, g.owner_name
       from freelance_gigs g where g.shoot_date >= $1::date and g.shoot_date < $1::date + interval '1 month'
     ) x order by date, "time", title, id`, [`${ym}-01`]);
  return rows.map((r) => ({ ...r, href: `/${r.kind}/${r.id}` }));
}
