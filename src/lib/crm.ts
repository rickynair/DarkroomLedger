import { query, queryOne } from "./db";
import { todayKL, klDate } from "./dates";
import { round2 } from "./money";
import { GIG_HAS_LIVE_INVOICE } from "./gigs";
import { listDocuments } from "./documents";
import { addMonths } from "./earnings";

export const LEAD_SOURCES = ["Referral", "Instagram", "Facebook", "WhatsApp", "Google", "Repeat client", "Walk-in", "Other"];

/* --------------------------------- profile --------------------------------- */

export type ClientCrm = { leadSource: string; tags: string[] };

export async function getCrm(clientId: number): Promise<ClientCrm> {
  const r = await queryOne<{ lead_source: string; tags: string[] }>("select lead_source, tags from clients where id = $1", [clientId]);
  return { leadSource: r?.lead_source ?? "", tags: r?.tags ?? [] };
}

/** "wedding, vip ,, Wedding" → ["wedding","vip"]: lower case, trimmed, de-duplicated, at most 12. */
export function parseTags(raw: string): string[] {
  const out: string[] = [];
  for (const t of raw.split(/[,\n]/)) {
    const v = t.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);
    if (v && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 12);
}

export async function allTags(): Promise<string[]> {
  const r = await query<{ t: string }>("select distinct unnest(tags) t from clients order by 1");
  return r.map((x) => x.t);
}

/* ---------------------------------- stats ---------------------------------- */

export type ClientStats = { lifetime: number; jobs: number; avg: number; owed: number; months: { ym: string; total: number }[]; since: string | null };

/** Money received from a client (invoice payments + paid freelance jobs without a live invoice), the same rules as Earnings. */
export async function clientStats(clientId: number): Promise<ClientStats> {
  const ym = todayKL().slice(0, 7);
  const from = addMonths(ym, -11);
  const [pay, gigs, jobs, docs, first] = await Promise.all([
    query<{ ym: string; s: string }>(
      `select to_char(p.paid_date,'YYYY-MM') ym, sum(p.amount)::text s from payments p join documents d on d.id = p.document_id
       where d.client_id = $1 and d.status <> 'void' and p.deleted_at is null and d.doc_type = 'invoice' group by 1`, [clientId]),
    query<{ ym: string; s: string }>(
      `select to_char(coalesce(paid_date, shoot_date),'YYYY-MM') ym, sum(payment_amount)::text s from freelance_gigs g
       where client_id = $1 and paid and not ${GIG_HAS_LIVE_INVOICE} and coalesce(paid_date, shoot_date) is not null group by 1`, [clientId]),
    queryOne<{ n: string }>(
      `select ((select count(*) from bookings where client_id = $1 and status <> 'cancelled') + (select count(*) from freelance_gigs where client_id = $1))::text n`, [clientId]),
    listDocuments({ type: "invoice" }),
    queryOne<{ d: string | null }>(
      `select min(d)::text d from (select min(created_at)::date d from documents where client_id = $1 union all select min(shoot_date) from freelance_gigs where client_id = $1 union all select min(created_at)::date from bookings where client_id = $1) x`, [clientId]),
  ]);
  const by = new Map<string, number>();
  for (const r of [...pay, ...gigs]) by.set(r.ym, (by.get(r.ym) ?? 0) + Number(r.s));
  const lifetime = round2([...by.values()].reduce((a, b) => a + b, 0));
  const months: { ym: string; total: number }[] = [];
  for (let m = from; m <= ym; m = addMonths(m, 1)) months.push({ ym: m, total: round2(by.get(m) ?? 0) });
  const n = Number(jobs?.n ?? 0);
  return { lifetime, jobs: n, avg: n > 0 ? round2(lifetime / n) : 0, owed: round2(docs.filter((d) => d.clientId === clientId && d.storedStatus !== "draft" && d.storedStatus !== "void" && d.balance > 0).reduce((t, d) => t + d.balance, 0)), months, since: first?.d ?? null };
}

/* -------------------------------- timeline --------------------------------- */

export type TimelineItem = { date: string; kind: "booking" | "invoice" | "quote" | "payment" | "job" | "note"; title: string; detail: string; href: string | null };

export async function clientTimeline(clientId: number, limit = 40): Promise<TimelineItem[]> {
  const [bk, docs, pays, gigs, notes] = await Promise.all([
    query<{ id: number; title: string; status: string; d: string }>(
      `select b.id, b.title, b.status, coalesce((select min(event_date) from booking_events e where e.booking_id = b.id)::text, b.created_at::date::text) d from bookings b where b.client_id = $1`, [clientId]),
    query<{ id: number; number: string; doc_type: string; status: string; d: string }>(
      `select id, number, doc_type, status, issue_date::text d from documents where client_id = $1 and status <> 'void'`, [clientId]),
    query<{ id: number; document_id: number; number: string; amount: string; d: string }>(
      `select p.id, p.document_id, d.number, p.amount::text, p.paid_date::text d from payments p join documents d on d.id = p.document_id where d.client_id = $1 and p.deleted_at is null`, [clientId]),
    query<{ id: number; name: string; paid: boolean; amount: string; d: string }>(
      `select id, name, paid, payment_amount::text amount, coalesce(shoot_date, created_at::date)::text d from freelance_gigs where client_id = $1`, [clientId]),
    query<{ id: number; body: string; at: Date }>("select id, body, created_at at from client_notes where client_id = $1", [clientId]),
  ]);
  const rm2 = (s: string) => `RM ${Number(s).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const items: TimelineItem[] = [
    ...bk.map((b): TimelineItem => ({ date: b.d.slice(0, 10), kind: "booking", title: b.title, detail: `Booking · ${b.status}`, href: `/bookings/${b.id}` })),
    ...docs.map((d): TimelineItem => ({ date: d.d.slice(0, 10), kind: d.doc_type === "quote" ? "quote" : "invoice", title: d.number, detail: `${d.doc_type === "quote" ? "Quote" : "Invoice"} · ${d.status}`, href: `/${d.doc_type}s/${d.id}` })),
    ...pays.map((p): TimelineItem => ({ date: p.d.slice(0, 10), kind: "payment", title: `${rm2(p.amount)} received`, detail: `On ${p.number}`, href: `/invoices/${p.document_id}` })),
    ...gigs.map((g): TimelineItem => ({ date: g.d.slice(0, 10), kind: "job", title: g.name, detail: `Freelance job · ${rm2(g.amount)} · ${g.paid ? "paid" : "unpaid"}`, href: `/gigs/${g.id}/edit` })),
    ...notes.map((n): TimelineItem => ({ date: klDate(n.at), kind: "note", title: n.body, detail: "Note", href: null })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/* --------------------------------- notes ----------------------------------- */

export async function listNotes(clientId: number) {
  return query<{ id: number; body: string; created_at: Date }>("select id, body, created_at from client_notes where client_id = $1 order by created_at desc, id desc", [clientId]);
}

/* ---------------------------- special dates -------------------------------- */

export type SpecialDate = { id: number; clientId: number; clientName: string; label: string; month: number; day: number; year: number | null; next: string; inDays: number };

const daysIn = (m: number, y: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The next time month/day comes round on or after `today` (29 Feb falls on 28 Feb in non-leap years). */
export function nextOccurrence(month: number, day: number, today: string): string {
  const y = Number(today.slice(0, 4));
  const at = (yy: number) => `${yy}-${String(month).padStart(2, "0")}-${String(Math.min(day, daysIn(month, yy))).padStart(2, "0")}`;
  return at(y) >= today ? at(y) : at(y + 1);
}

export async function listSpecialDates(clientId?: number, within?: number): Promise<SpecialDate[]> {
  const today = todayKL();
  const rows = await query<{ id: number; client_id: number; name: string; label: string; month: number; day: number; year: number | null }>(
    `select s.id, s.client_id, c.name, s.label, s.month, s.day, s.year from special_dates s join clients c on c.id = s.client_id ${clientId ? "where s.client_id = $1" : ""}`,
    clientId ? [clientId] : []);
  const out = rows.map((r): SpecialDate => {
    const next = nextOccurrence(r.month, r.day, today);
    return { id: r.id, clientId: r.client_id, clientName: r.name, label: r.label, month: r.month, day: r.day, year: r.year, next, inDays: Math.round((Date.parse(next) - Date.parse(today)) / 86400000) };
  });
  return out.filter((s) => within == null || s.inDays <= within).sort((a, b) => a.inDays - b.inDays);
}

/* ---------------------------------- tasks ---------------------------------- */

export type Task = { id: number; title: string; dueDate: string | null; clientId: number | null; clientName: string | null; bookingId: number | null; doneAt: Date | null; overdue: boolean };

type TaskRow = { id: number; title: string; due_date: string | null; client_id: number | null; client_name: string | null; booking_id: number | null; done_at: Date | null };
const mapTask = (r: TaskRow, today: string): Task => ({
  id: r.id, title: r.title, dueDate: r.due_date, clientId: r.client_id, clientName: r.client_name, bookingId: r.booking_id, doneAt: r.done_at,
  overdue: !r.done_at && !!r.due_date && r.due_date < today,
});
const TASK_SQL = `select t.id, t.title, t.due_date::text due_date, t.client_id, c.name client_name, t.booking_id, t.done_at from tasks t left join clients c on c.id = t.client_id`;

/** Open tasks: dated ones first (soonest first), then undated. */
export async function listOpenTasks(clientId?: number): Promise<Task[]> {
  const today = todayKL();
  const rows = await query<TaskRow>(`${TASK_SQL} where t.done_at is null ${clientId ? "and t.client_id = $1" : ""} order by t.due_date nulls last, t.id`, clientId ? [clientId] : []);
  return rows.map((r) => mapTask(r, today));
}

export async function listDoneTasks(limit = 10): Promise<Task[]> {
  const today = todayKL();
  const rows = await query<TaskRow>(`${TASK_SQL} where t.done_at is not null order by t.done_at desc limit $1`, [limit]);
  return rows.map((r) => mapTask(r, today));
}

/** What Home shows: overdue + due today/tomorrow, then upcoming special dates. */
export async function todoSummary(): Promise<{ tasks: Task[]; openCount: number; dates: SpecialDate[] }> {
  const today = todayKL();
  const open = await listOpenTasks();
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return { tasks: open.filter((t) => t.dueDate && t.dueDate <= tomorrow).slice(0, 5), openCount: open.length, dates: await listSpecialDates(undefined, 14) };
}

