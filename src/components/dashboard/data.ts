import { query } from "@/lib/db";
import { listDocuments, todayStr } from "@/lib/documents";

export async function paidThisMonth(): Promise<number> {
  const today = todayStr();
  const start = `${today.slice(0, 7)}-01`;
  const [y, m] = today.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const r = await query<{ s: string }>(
    `select coalesce(sum(p.amount),0)::text s from payments p
     join documents d on d.id = p.document_id
     where d.status <> 'void' and p.paid_date >= $1 and p.paid_date < $2`,
    [start, next],
  );
  return Number(r[0]?.s ?? 0);
}

export async function outstandingTotal(): Promise<number> {
  const rows = await listDocuments({ type: "invoice" });
  return rows
    .filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void" && r.balance > 0)
    .reduce((s, r) => s + r.balance, 0);
}

export type UpcomingEvent = {
  id: number; document_id: number; doc_type: string; number: string; label: string;
  event_date: string; start_time: string | null; end_time: string | null; venue: string; client: string | null;
};

export async function upcomingEvents(limit = 6): Promise<UpcomingEvent[]> {
  return query<UpcomingEvent>(
    `select e.id, e.document_id, d.doc_type, d.number, e.label, e.event_date, e.start_time, e.end_time, e.venue,
            case when c.name2 is not null and c.name2 <> '' then c.name || ' & ' || c.name2 else c.name end as client
     from document_events e
     join documents d on d.id = e.document_id and d.status <> 'void'
     left join clients c on c.id = d.client_id
     where e.event_date >= $1
     order by e.event_date, e.start_time nulls last, e.id
     limit $2`,
    [todayStr(), limit],
  );
}
