import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { clientDisplayName, listClients } from "@/lib/clients";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  await requireSession();
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const clients = await listClients(q);
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Clients</h1>
        <Link href="/clients/new" data-testid="client-new" className="btn">New client</Link>
      </div>
      <form role="search" className="flex gap-2">
        <label htmlFor="client-search" className="sr-only">Search clients</label>
        <input id="client-search" name="q" type="search" defaultValue={q} data-testid="client-search"
          placeholder="Search name, company or email" className="input" />
        <button type="submit" className="btn btn-ghost">Search</button>
      </form>
      {clients.length === 0 ? (
        <div className="card text-center py-10" data-testid="clients-empty">
          <p className="text-muted">{q ? `No clients match “${q}”.` : "No clients yet. Add your first client to start invoicing."}</p>
          {!q && <Link href="/clients/new" className="btn mt-4">Add client</Link>}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="client-list">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`} data-testid={`client-card-${c.id}`}
                className="card block hover:bg-surface2 min-h-11">
                <div className="font-semibold">{clientDisplayName(c)}</div>
                {c.company && <div className="text-sm text-amber">{c.company}</div>}
                <div className="text-sm text-muted mt-1 break-words">
                  {[c.email, c.phone].filter(Boolean).join(" · ") || "No contact details"}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
