import { query, queryOne } from "./db";

export type Gig = {
  id: number;
  name: string;
  owner_name: string;
  owner_contact: string;
  client_id: number | null;
  shoot_date: string | null;
  shoot_time: "" | "AM" | "PM";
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
};

type Row = Omit<Gig, "payment_amount"> & { payment_amount: string };
const map = (r: Row): Gig => ({ ...r, payment_amount: Number(r.payment_amount) });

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

export async function listGigs(f: GigFilter & { sort?: "asc" | "desc" } = {}): Promise<Gig[]> {
  const w = where(f);
  const dir = f.sort === "asc" ? "asc" : "desc";
  const rows = await query<Row>(
    `select * from freelance_gigs ${w.sql} order by shoot_date ${dir} nulls last, id ${dir}`,
    w.params,
  );
  return rows.map(map);
}

export async function getGig(id: number): Promise<Gig | null> {
  if (!Number.isInteger(id)) return null;
  const r = await queryOne<Row>("select * from freelance_gigs where id = $1", [id]);
  return r ? map(r) : null;
}

/** Totals for the filter ({} = everything). unpaid = total - paid. */
export async function gigTotals(f: GigFilter = {}) {
  const w = where(f);
  const r = await queryOne<{ total: string; paid: string; count: string }>(
    `select coalesce(sum(payment_amount),0)::text total,
            coalesce(sum(payment_amount) filter (where paid),0)::text paid,
            count(*)::text count
     from freelance_gigs ${w.sql}`,
    w.params,
  );
  const total = Number(r?.total ?? 0);
  const paid = Number(r?.paid ?? 0);
  return { total, paid, unpaid: Math.round((total - paid) * 100) / 100, count: Number(r?.count ?? 0) };
}

/** Distinct years that have gigs, newest first. */
export async function getYearsWithGigs(): Promise<number[]> {
  const rows = await query<{ y: number }>(
    "select distinct extract(year from shoot_date)::int y from freelance_gigs where shoot_date is not null order by y desc",
  );
  return rows.map((r) => r.y);
}

/** A freelance client's jobs, newest first, with what they have paid and what is still to collect. */
export async function gigsForClient(clientId: number) {
  const rows = await query<Row>(
    "select * from freelance_gigs where client_id = $1 order by shoot_date desc nulls last, id desc", [clientId]);
  const gigs = rows.map(map);
  const total = gigs.reduce((s, g) => s + g.payment_amount, 0);
  const paid = gigs.filter((g) => g.paid).reduce((s, g) => s + g.payment_amount, 0);
  return { gigs, total, paid, unpaid: Math.round((total - paid) * 100) / 100 };
}
