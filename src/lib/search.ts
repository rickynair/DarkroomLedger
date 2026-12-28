import { query } from "./db";
import { listDocuments, type DocType } from "./documents";
import { rm } from "./money";

/** One search across the whole book. Every value is a bound parameter; % and _ typed by the user are literal. */
export const SEARCH_MIN = 2;
const PER_GROUP = 5;

export type SearchHit = { href: string; title: string; sub: string; status?: string };
export type SearchGroup = { key: "clients" | "freelance" | "own" | "invoices" | "quotes"; label: string; hits: SearchHit[]; more: boolean };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const join = (...p: (string | null | undefined)[]) => p.filter(Boolean).join(" · ");
const fmt = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
/** Client name as shown ("Arun & Priya"), for a table aliased `c`. */
const NAME = "concat_ws(' & ', c.name, nullif(c.name2,''))";

const group = (key: SearchGroup["key"], label: string, hits: SearchHit[]): SearchGroup => ({ key, label, hits: hits.slice(0, PER_GROUP), more: hits.length > PER_GROUP });

async function documents(type: DocType, like: string): Promise<SearchHit[]> {
  const found = await query<{ id: number }>(
    `select d.id from documents d left join clients c on c.id = d.client_id left join bookings b on b.id = d.booking_id
     where d.doc_type = $1 and (d.number ilike $2 or ${NAME} ilike $2 or c.company ilike $2 or b.title ilike $2
       or exists (select 1 from document_events e where e.document_id = d.id and e.venue ilike $2))
     order by d.id desc limit $3`,
    [type, like, PER_GROUP + 1],
  );
  // listDocuments works out the status people see (Overdue, Paid, Void...), newest first.
  const rows = await listDocuments({ ids: found.map((r) => r.id) });
  return rows.map((r) => ({ href: `/${type}s/${r.id}`, title: r.number, sub: join(r.clientName || "No client", rm(r.total)), status: r.status }));
}

export async function searchAll(raw: string): Promise<SearchGroup[]> {
  const q = raw.replace(/\0/g, "").trim().slice(0, 100);
  if (q.length < SEARCH_MIN) return [];
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const limit = PER_GROUP + 1;
  const [clients, gigs, own, invoices, quotes] = await Promise.all([
    query<{ id: number; name: string; company: string | null; phone: string | null; kind: string }>(
      `select c.id, ${NAME} as name, c.company, c.phone, c.kind from clients c
       where ${NAME} ilike $1 or c.company ilike $1 or c.contact_person ilike $1 or c.phone ilike $1
       order by lower(c.name), c.id limit $2`, [like, limit]),
    query<{ id: number; name: string; who: string | null; location: string; shoot_date: string | null }>(
      `select g.id, g.name, coalesce(nullif(c.name,''), g.owner_name) as who, g.location, g.shoot_date
       from freelance_gigs g left join clients c on c.id = g.client_id
       where g.name ilike $1 or g.owner_name ilike $1 or g.location ilike $1 or g.owner_contact ilike $1 or ${NAME} ilike $1
       order by g.shoot_date desc nulls last, g.id desc limit $2`, [like, limit]),
    query<{ id: number; title: string; status: string; client: string; venue: string | null; event_date: string | null }>(
      `select b.id, b.title, b.status, ${NAME} as client, e.venue, e.event_date
       from bookings b left join clients c on c.id = b.client_id
       left join lateral (select venue, event_date from booking_events where booking_id = b.id order by (venue ilike $1) desc nulls last, position, id limit 1) e on true
       where b.title ilike $1 or ${NAME} ilike $1 or c.company ilike $1
         or exists (select 1 from booking_events x where x.booking_id = b.id and x.venue ilike $1)
       order by e.event_date desc nulls last, b.id desc limit $2`, [like, limit]),
    documents("invoice", like),
    documents("quote", like),
  ]);
  return [
    group("clients", "Clients", clients.map((r) => ({ href: `/clients/${r.id}`, title: r.name, sub: join(r.kind === "freelance" ? "Hires me" : "My client", r.company, r.phone) }))),
    group("freelance", "Freelance jobs", gigs.map((r) => ({ href: `/freelance/${r.id}`, title: r.name, sub: join(fmt(r.shoot_date), r.who, r.location) }))),
    group("own", "Own jobs", own.map((r) => ({ href: `/own/${r.id}`, title: r.title, sub: join(fmt(r.event_date), r.client, r.venue), status: cap(r.status) }))),
    group("invoices", "Invoices", invoices),
    group("quotes", "Quotes", quotes),
  ].filter((g) => g.hits.length > 0);
}
