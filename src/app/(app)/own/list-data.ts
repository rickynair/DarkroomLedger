import { BOOKING_STATUSES, listBookings, type BookingListRow } from "@/lib/bookings";
import { listCategories } from "@/lib/catalog";
import { todayKL } from "@/lib/dates";
import { query } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { isYm } from "@/lib/earnings";
import { appOrigin } from "@/lib/google/config";
import { bookingJobStatus, type JobStatus } from "@/lib/jobs";
import { jobStage, nextDate, sortStage, STAGE_TABS, type Stage } from "@/lib/own";
import { getMsgBiz } from "@/lib/reminders";
import { sharePath } from "@/lib/share";

export type OwnParams = { tab?: string; q?: string; ym?: string; cat?: string; stage?: string; filter?: string; status?: string; saved?: string; deleted?: string; cal?: string; gig?: string };

export type OwnRow = BookingListRow & { money: JobStatus; venue: string };

const MONEY: JobStatus[] = ["To invoice", "Awaiting payment", "Paid"];

/** Everything the own-jobs list shows for this URL. `selectedId` (the open job) picks the tab when the URL names none. */
export async function loadOwnList(sp: OwnParams, selectedId?: number) {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const q = str(sp.q).trim();
  const ym = isYm(sp.ym) ? sp.ym : "";
  const stage = (BOOKING_STATUSES as readonly string[]).includes(str(sp.stage)) ? str(sp.stage) : "";
  const cat = Number(sp.cat) > 0 ? Number(sp.cat) : 0;
  const status = MONEY.find((s) => s === sp.status) ?? "";
  const unpaid = sp.filter === "unpaid";
  const filtered = !!(q || ym || stage || cat || status || unpaid);
  const asked = STAGE_TABS.find((t) => t === sp.tab) ?? (sp.status === "Upcoming" ? ("upcoming" as const) : null);

  const [bookings, events, companies, categories, invoices, biz, origin] = await Promise.all([
    listBookings(),
    query<{ booking_id: number; venue: string; event_date: string | null }>("select booking_id, venue, event_date from booking_events order by event_date nulls last, start_time nulls last, position, id"),
    query<{ id: number; company: string }>("select b.id, c.company from bookings b join clients c on c.id = b.client_id where coalesce(c.company, '') <> ''"),
    listCategories(),
    listDocuments({ type: "invoice" }),
    getMsgBiz(),
    appOrigin(),
  ]);
  const today = todayKL();
  const companyOf = new Map(companies.map((c) => [c.id, c.company]));
  const all: OwnRow[] = bookings.map((b) => {
    const mine = events.filter((e) => e.booking_id === b.id);
    const next = nextDate(mine.map((e) => e.event_date), today);
    const venue = (mine.find((e) => e.venue && e.event_date === next) ?? mine.find((e) => e.venue))?.venue ?? "";
    return { ...b, money: bookingJobStatus(b, today), venue };
  });
  const lc = q.toLowerCase();
  const matches = all.filter((r) =>
    (!stage || r.status === stage) && (!cat || r.categoryId === cat) && (!status || r.money === status) &&
    (!ym || !!r.nextEventDate?.startsWith(ym)) && (!unpaid || (r.money !== "Paid" && r.money !== "Cancelled")) &&
    (!lc || `${r.title} ${r.clientName} ${companyOf.get(r.id) ?? ""} ${r.venue}`.toLowerCase().includes(lc)));
  const byTab = Object.fromEntries(STAGE_TABS.map((t) => [t, sortStage(matches.filter((r) => jobStage(r, today) === t), t)])) as Record<Stage, OwnRow[]>;
  const selected = selectedId ? matches.find((r) => r.id === selectedId) : undefined;
  const tab: Stage | null = asked ?? (filtered ? null : selected ? jobStage(selected, today) : "upcoming");

  // Filters travel with every link; the tab only when the URL chose one.
  const keep: Record<string, string> = {};
  if (q) keep.q = q;
  if (ym) keep.ym = ym;
  if (cat) keep.cat = String(cat);
  if (stage) keep.stage = stage;
  if (status) keep.status = status;
  if (unpaid) keep.filter = "unpaid";

  return {
    sp, q, ym, stage, cat, filtered, keep, asked, tab, today, categories,
    rows: tab ? byTab[tab] : STAGE_TABS.flatMap((t) => byTab[t]),
    counts: { upcoming: byTab.upcoming.length, progress: byTab.progress.length, done: byTab.done.length },
    total: all.length,
    invoices, stepCtx: { biz, today, link: (id: number) => `${origin}${sharePath(id)}` },
  };
}
export type OwnListModel = Awaited<ReturnType<typeof loadOwnList>>;

export const listHref = (path: string, params: Record<string, string>) => {
  const p = new URLSearchParams(params);
  return p.size ? `${path}?${p}` : path;
};
