import { query, queryOne } from "./db";

export type Client = {
  id: number;
  name: string;
  name2: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  kind?: ClientKind;
  notes?: string | null;
  contact_person?: string | null;
};

/** own = a client of my business (quotes, invoices, bookings); freelance = someone who hires me to shoot. */
export type ClientKind = "own" | "freelance";
export const parseKind = (v: unknown): ClientKind | null => (v === "own" || v === "freelance" ? v : null);

/** "Arun & Priya" when name2 is set, otherwise just the name. */
export function clientDisplayName(c: { name: string; name2?: string | null }) {
  const n2 = c.name2?.trim();
  return n2 ? `${c.name.trim()} & ${n2}` : c.name.trim();
}

/** Display name plus company in parentheses, e.g. "Arun & Priya (Acme)". */
export function clientLabel(c: { name: string; name2?: string | null; company?: string | null }) {
  const co = c.company?.trim();
  return co ? `${clientDisplayName(c)} (${co})` : clientDisplayName(c);
}

const COLS = "id, name, name2, company, email, phone, address, kind, notes, contact_person";

/** Clients of one kind (default "own": booking pickers stay own-only). Pass "all" for invoice/quote pickers and the
 *  assistant: own clients first, then freelance ones. */
export async function listClients(search?: string, kind: ClientKind | "all" = "own"): Promise<Client[]> {
  const q = search?.trim();
  const all = kind === "all";
  const order = "order by (kind = 'freelance'), lower(name), id";
  if (!q) return query<Client>(`select ${COLS} from clients where ${all ? "true" : "kind = $1"} ${order}`, all ? [] : [kind]);
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return query<Client>(
    `select ${COLS} from clients
     where ${all ? "true" : "kind = $2"} and (name ilike $1 or coalesce(name2,'') ilike $1 or coalesce(company,'') ilike $1 or coalesce(email,'') ilike $1)
     ${order}`,
    all ? [like] : [like, kind],
  );
}

export async function clientKindCounts(): Promise<Record<ClientKind, number>> {
  const r = await queryOne<{ own: string; freelance: string }>(
    "select count(*) filter (where kind = 'own')::text own, count(*) filter (where kind = 'freelance')::text freelance from clients",
  );
  return { own: Number(r?.own ?? 0), freelance: Number(r?.freelance ?? 0) };
}

export async function getClient(id: number): Promise<Client | null> {
  return queryOne<Client>(`select ${COLS} from clients where id = $1`, [id]);
}

export type GigClientOption = { id: number; label: string; owner: string; contact: string };

/** Freelance clients as picker options for the job form, with the text copied into the job's owner fields. */
export async function listGigClientOptions(): Promise<GigClientOption[]> {
  const rows = await listClients("", "freelance");
  return rows.map((c) => ({
    id: c.id, label: clientLabel(c), owner: c.name.trim(),
    contact: [c.contact_person?.trim(), c.phone?.trim()].filter(Boolean).join(" · "),
  }));
}

/** Only allow going back to the job form after creating a client (no open redirects). */
export function safeNext(v: string | undefined | null): string | null {
  return v && /^\/gigs\/(new|\d+\/edit)$/.test(v) ? v : null;
}
