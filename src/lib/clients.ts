import { query, queryOne } from "./db";

export type Client = {
  id: number;
  name: string;
  name2: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
};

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

export async function listClients(search?: string): Promise<Client[]> {
  const q = search?.trim();
  const cols = "id, name, name2, company, email, phone, address";
  if (!q) return query<Client>(`select ${cols} from clients order by lower(name), id`);
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return query<Client>(
    `select ${cols} from clients
     where name ilike $1 or coalesce(name2,'') ilike $1 or coalesce(company,'') ilike $1 or coalesce(email,'') ilike $1
     order by lower(name), id`,
    [like],
  );
}

export async function getClient(id: number): Promise<Client | null> {
  return queryOne<Client>("select id, name, name2, company, email, phone, address from clients where id = $1", [id]);
}
