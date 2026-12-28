import { query, queryOne } from "./db";
import { listDocuments, type DocumentListRow } from "./documents";
import { round2 } from "./money";
import { todayKL } from "./dates";
import { isOver } from "./freelance";
import { mobileIn } from "./whatsapp";

export type Gig = {
  id: number;
  name: string;
  owner_name: string;
  owner_contact: string;
  client_id: number | null;
  shoot_date: string | null;
  shoot_time: "" | "AM" | "PM";
  /** Exact times (HH:MM), optional. When start_time is set, shoot_time is derived from it. */
  start_time: string | null;
  end_time: string | null;
  location: string;
  shooter_role: "Main" | "2nd Shooter";
  payment_amount: number;
  paid: boolean;
  paid_date: string | null;
  photos_handover: "Incomplete" | "Complete";
  next_action: string;
  due_date: string | null;
  due_time: "" | "AM" | "PM";
  notes: string;
  /** The Done tick and the day it was ticked. */
  done: boolean;
  done_at: string | null;
};

/** The invoice raised for a job. `counted` = it is sent and not void, so ITS payments are the income, not the job's own paid flag. */
export type GigInvoice = { id: number; number: string; status: string; storedStatus: string; counted: boolean; total: number; paid: number; balance: number };
export type GigWithInvoice = Gig & { invoice: GigInvoice | null };

/** SQL: true when the job (alias g) has a sent, non-void invoice. Every money aggregate must skip such jobs and count the invoice instead. */
export const GIG_HAS_LIVE_INVOICE = `exists (select 1 from documents gd where gd.gig_id = g.id and gd.doc_type = 'invoice' and gd.status not in ('void','draft'))`;

type Row = Omit<Gig, "payment_amount"> & { payment_amount: string };
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);
const map = (r: Row): Gig => ({ ...r, payment_amount: Number(r.payment_amount), start_time: hhmm(r.start_time), end_time: hhmm(r.end_time) });

export type GigFilter = { month?: number | null; year?: number | null; unpaid?: boolean; handover?: boolean };

function where(f: GigFilter) {
  const conds: string[] = [];
  const params: unknown[] = [];
  if (f.year) { params.push(f.year); conds.push(`extract(year from shoot_date) = $${params.length}`); }
  if (f.month) { params.push(f.month); conds.push(`extract(month from shoot_date) = $${params.length}`); }
  if (f.unpaid) conds.push("not paid");
  if (f.handover) conds.push("photos_handover = 'Incomplete'");
  return { sql: conds.length ? `where ${conds.join(" and ")}` : "", params };
}

/** Attach each job's current (non-void) main invoice (add-ons don't count): a sent one wins over a draft revision. */
async function withInvoices(gigs: Gig[]): Promise<GigWithInvoice[]> {
  if (!gigs.length) return [];
  const links = await query<{ id: number; gig_id: number; status: string }>(
    "select id, gig_id, status from documents where gig_id = any($1::int[]) and doc_type = 'invoice' and status <> 'void' and parent_id is null order by (status = 'draft'), id desc",
    [gigs.map((g) => g.id)]);
  if (!links.length) return gigs.map((g) => ({ ...g, invoice: null }));
  const docs = new Map((await listDocuments({ ids: links.map((l) => l.id) })).map((d) => [d.id, d]));
  return gigs.map((g) => {
    const l = links.find((x) => x.gig_id === g.id);
    const d = l && docs.get(l.id);
    return { ...g, invoice: d ? { id: d.id, number: d.number, status: d.status, storedStatus: d.storedStatus, counted: d.storedStatus !== "draft", total: d.total, paid: d.paid, balance: d.balance } : null };
  });
}

export async function listGigs(f: GigFilter & { sort?: "asc" | "desc" } = {}): Promise<GigWithInvoice[]> {
  const w = where(f);
  const dir = f.sort === "asc" ? "asc" : "desc";
  const rows = await query<Row>(
    `select * from freelance_gigs ${w.sql} order by shoot_date ${dir} nulls last, id ${dir}`,
    w.params,
  );
  return withInvoices(rows.map(map));
}

export async function getGig(id: number): Promise<GigWithInvoice | null> {
  if (!Number.isInteger(id)) return null;
  const r = await queryOne<Row>("select * from freelance_gigs where id = $1", [id]);
  return r ? (await withInvoices([map(r)]))[0] : null;
}

/** Totals for the filter ({} = everything). A job with a sent invoice counts through that invoice (total, paid, balance);
 *  any other job counts by its own amount and paid flag, so nothing is counted twice. unpaid = total - paid. */
export async function gigTotals(f: GigFilter = {}) {
  const w = where(f);
  const rows = await query<{ id: number; payment_amount: string; paid: boolean; linked: boolean; done: boolean; shoot_date: string | null }>(
    `select id, payment_amount, paid, done, shoot_date::text, ${GIG_HAS_LIVE_INVOICE} linked from freelance_gigs g ${w.sql}`,
    w.params,
  );
  let total = 0, paid = 0, upcoming = 0;
  const today = todayKL();
  for (const r of rows) if (!r.linked) {
    total += Number(r.payment_amount);
    if (r.paid) paid += Number(r.payment_amount);
    else if (!isOver({ done: r.done, shootDate: r.shoot_date }, today)) upcoming += Number(r.payment_amount);
  }
  const linkedIds = rows.filter((r) => r.linked).map((r) => r.id);
  if (linkedIds.length) {
    const ids = (await query<{ id: number }>(
      "select id from documents where gig_id = any($1::int[]) and doc_type = 'invoice' and status not in ('void','draft')", [linkedIds])).map((d) => d.id);
    for (const d of await listDocuments({ ids })) { total += d.total; paid += d.total - d.balance; }
  }
  total = round2(total); paid = round2(paid);
  // unpaid = toCollect + upcoming, to the cent. Upcoming = not shot yet and no sent invoice; everything else unpaid is to collect.
  const unpaid = round2(total - paid);
  upcoming = round2(upcoming);
  return { total, paid, unpaid, upcoming, toCollect: round2(unpaid - upcoming), count: rows.length };
}

/** Keeps a mobile written in the job's contact on the job's own freelance client, only when that client has no phone at all. */
export async function saveContactPhone(gigId: number): Promise<void> {
  const g = await queryOne<{ owner_contact: string; client_id: number; phone: string | null }>(
    `select g.owner_contact, c.id client_id, c.phone from freelance_gigs g join clients c on c.id = g.client_id and c.kind = 'freelance'
     where g.id = $1`, [gigId]);
  const phone = g && !g.phone?.trim() ? mobileIn(g.owner_contact) : null;
  if (phone) await query("update clients set phone = $2 where id = $1 and btrim(coalesce(phone, '')) = ''", [g!.client_id, phone]);
}

/** Distinct years that have gigs, newest first. */
export async function getYearsWithGigs(): Promise<number[]> {
  const rows = await query<{ y: number }>(
    "select distinct extract(year from shoot_date)::int y from freelance_gigs where shoot_date is not null order by y desc",
  );
  return rows.map((r) => r.y);
}

export type ClientInvoiceRow = Pick<DocumentListRow, "id" | "number" | "status" | "storedStatus" | "total" | "paid" | "balance" | "issueDate" | "gigId">;

/** A freelance client's jobs and invoices, with what they have paid and what is still to collect.
 *  Same no-double-count rule as Earnings: a job with a sent invoice counts through the invoice, other jobs by their own flag. */
export async function gigsForClient(clientId: number) {
  const rows = await query<Row>(
    "select * from freelance_gigs where client_id = $1 order by shoot_date desc nulls last, id desc", [clientId]);
  const gigs = await withInvoices(rows.map(map));
  const gigIds = gigs.map((g) => g.id);
  const [mine, viaGig] = await Promise.all([
    listDocuments({ type: "invoice", clientId }),
    gigIds.length ? query<{ id: number }>("select id from documents where gig_id = any($1::int[]) and doc_type = 'invoice'", [gigIds]) : Promise.resolve([]),
  ]);
  const extra = viaGig.map((r) => r.id).filter((id) => !mine.some((d) => d.id === id));
  const invoices = [...mine, ...(extra.length ? await listDocuments({ ids: extra }) : [])].sort((a, b) => b.id - a.id);
  const live = invoices.filter((d) => d.storedStatus !== "draft" && d.storedStatus !== "void");
  const solo = gigs.filter((g) => !g.invoice?.counted);
  const earned = round2(live.reduce((s, d) => s + d.paid, 0) + solo.filter((g) => g.paid).reduce((s, g) => s + g.payment_amount, 0));
  const unpaid = round2(live.reduce((s, d) => s + Math.max(d.balance, 0), 0) + solo.filter((g) => !g.paid).reduce((s, g) => s + g.payment_amount, 0));
  return { gigs, invoices, earned, paid: earned, unpaid };
}

/** Per-job profit: what has actually been received (through the invoice when there is a sent one, else the job's paid flag)
 *  minus the job's expenses. Reimbursed money is invoice income and the expense stays a cost, so neither hides the other. */
export async function gigProfit(gigId: number) {
  const g = await queryOne<{ payment_amount: string; paid: boolean; linked: boolean }>(
    `select payment_amount, paid, ${GIG_HAS_LIVE_INVOICE} linked from freelance_gigs g where id = $1`, [gigId]);
  if (!g) return null;
  let received = g.paid ? Number(g.payment_amount) : 0;
  let billed = Number(g.payment_amount);
  if (g.linked) {
    const ids = (await query<{ id: number }>("select id from documents where gig_id = $1 and doc_type = 'invoice' and status not in ('void','draft')", [gigId])).map((d) => d.id);
    const docs = await listDocuments({ ids });
    received = docs.reduce((s, d) => s + d.paid, 0);
    billed = docs.reduce((s, d) => s + d.total, 0);
  }
  const e = await queryOne<{ total: string; reimbursable: string; unbilled: string }>(
    `select coalesce(sum(amount),0)::text total,
            coalesce(sum(amount) filter (where reimbursable),0)::text reimbursable,
            coalesce(sum(amount) filter (where reimbursable and billed_document_id is null),0)::text unbilled
     from expenses where gig_id = $1`, [gigId]);
  const expenses = round2(Number(e?.total ?? 0));
  return {
    received: round2(received), billed: round2(billed), expenses,
    reimbursable: round2(Number(e?.reimbursable ?? 0)), unbilled: round2(Number(e?.unbilled ?? 0)),
    profit: round2(received - expenses),
  };
}
