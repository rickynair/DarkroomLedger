import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { clientDisplayName, clientKindCounts, listClients, parseKind } from "@/lib/clients";
import { allTags } from "@/lib/crm";
import { query } from "@/lib/db";

type SP = { q?: string | string[]; kind?: string | string[]; tag?: string | string[] };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const q = first(sp.q)?.trim() ?? "";
  const kind = parseKind(first(sp.kind)) ?? "own";
  const freelance = kind === "freelance";
  const tag = first(sp.tag)?.trim().toLowerCase() ?? "";
  const [all, counts, tags, meta] = await Promise.all([
    listClients(q, kind), clientKindCounts(), allTags(),
    query<{ id: number; tags: string[]; lead_source: string }>("select id, tags, lead_source from clients"),
  ]);
  const info = new Map(meta.map((m) => [m.id, m]));
  const clients = tag ? all.filter((c) => info.get(c.id)?.tags.includes(tag)) : all;
  const tagHref = (t: string) => `/clients?${new URLSearchParams({ ...(freelance ? { kind: "freelance" } : {}), ...(q ? { q } : {}), ...(t ? { tag: t } : {}) })}`;
  const tabs = [
    { k: "own", label: "Own projects", n: counts.own },
    { k: "freelance", label: "Freelance", n: counts.freelance },
  ] as const;
  const newHref = `/clients/new?kind=${kind}`;
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Clients</h1>
        <Link href="/clients/new" data-testid="client-new" className="btn">New client</Link>
      </div>
      <div role="tablist" aria-label="Client type" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {tabs.map((t) => {
          const on = t.k === kind;
          return (
            <Link key={t.k} role="tab" aria-selected={on} href={t.k === "own" ? "/clients" : `/clients?kind=${t.k}`} data-testid={`clients-tab-${t.k}`}
              className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${on ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>
              {t.label} ({t.n})
            </Link>
          );
        })}
      </div>
      <form role="search" className="flex gap-2">
        {freelance && <input type="hidden" name="kind" value="freelance" />}
        <label htmlFor="client-search" className="sr-only">Search clients</label>
        <input id="client-search" name="q" type="search" defaultValue={q} data-testid="client-search"
          placeholder="Search name, company or email" className="input" />
        <button type="submit" className="btn btn-ghost shrink-0">Search</button>
      </form>
      {tags.length > 0 && (
        <div className="flex gap-2 overflow-x-auto" aria-label="Filter by tag" data-testid="client-tag-filter">
          <Link href={tagHref("")} className={`min-h-11 px-3 inline-flex items-center rounded-full border text-sm whitespace-nowrap ${!tag ? "border-amber text-amber bg-surface2" : "border-line text-muted"}`}>All</Link>
          {tags.map((t) => <Link key={t} href={tagHref(t)} data-testid={`client-tag-${t}`} className={`min-h-11 px-3 inline-flex items-center rounded-full border text-sm whitespace-nowrap ${tag === t ? "border-amber text-amber bg-surface2" : "border-line text-muted"}`}>{t}</Link>)}
        </div>
      )}
      {clients.length === 0 ? (
        <div className="card text-center py-10" data-testid="clients-empty">
          <p className="text-muted">
            {q ? `No clients match “${q}”.`
              : freelance ? "No freelance clients yet. Add someone who hires you to shoot."
              : "No clients yet. Add your first client to start invoicing."}
          </p>
          {!q && <Link href={newHref} className="btn mt-4">Add client</Link>}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="client-list">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`} data-testid={`client-card-${c.id}`}
                className="card block hover:bg-surface2 min-h-11">
                <div className="font-semibold">{clientDisplayName(c)}</div>
                {c.company && <div className="text-sm text-amber">{c.company}</div>}
                {freelance && c.contact_person && <div className="text-sm text-amber">{c.contact_person}</div>}
                <div className="text-sm text-muted mt-1 break-words">
                  {[c.email, c.phone].filter(Boolean).join(" · ") || "No contact details"}
                </div>
                {(info.get(c.id)?.tags.length || info.get(c.id)?.lead_source) ? (
                  <div className="flex flex-wrap gap-1.5 mt-2" data-testid={`client-chips-${c.id}`}>
                    {info.get(c.id)!.lead_source && <span className="badge badge-sent">{info.get(c.id)!.lead_source}</span>}
                    {info.get(c.id)!.tags.map((t) => <span key={t} className="badge">{t}</span>)}
                  </div>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
