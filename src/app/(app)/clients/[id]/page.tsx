import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getClient } from "@/lib/clients";
import { gigsForClient } from "@/lib/gigs";
import { queryOne } from "@/lib/db";
import { rm } from "@/lib/money";
import { fmtDate } from "../../invoices/ui";
import { normalisePhone, waLink } from "@/lib/whatsapp";
import { ClientForm } from "../ClientForm";
import { DeleteClientButton } from "../DeleteClientButton";
import { KindChip } from "../KindChip";
import { SwitchKindButton } from "../SwitchKindButton";
import { updateClient } from "../actions";
import { ClientCrm } from "@/components/crm/ClientCrm";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const client = await getClient(id);
  if (!client) notFound();
  const kind = client.kind ?? "own";
  const freelance = kind === "freelance";
  const g = freelance ? await gigsForClient(id) : null;
  const used = await queryOne<{ n: string }>(
    freelance
      ? "select count(*)::text n from freelance_gigs where client_id = $1"
      : "select ((select count(*) from documents where client_id = $1) + (select count(*) from bookings where client_id = $1))::text n",
    [id]);
  const blocked = Number(used?.n) > 0
    ? (freelance ? "This client has freelance jobs, so its type can't be changed." : "This client has invoices, quotes or bookings, so its type can't be changed.")
    : null;
  return (
    <div className="grid gap-4 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">{freelance ? "Freelance client" : "Edit client"}</h1>
        <KindChip kind={kind} />
      </div>
      {client.phone && (
        <div className="flex flex-wrap gap-2" data-testid="client-contact">
          {waLink(client.phone) && (
            <a href={waLink(client.phone)!} target="_blank" rel="noopener" className="btn btn-ghost" data-testid="client-whatsapp">WhatsApp</a>
          )}
          <a href={`tel:${normalisePhone(client.phone) ? `+${normalisePhone(client.phone)}` : client.phone.replace(/[^\d+]/g, "")}`}
            className="btn btn-ghost" data-testid="client-call">Call {client.phone}</a>
        </div>
      )}
      {g && (
        <section className="grid gap-3" aria-label="Freelance jobs" data-testid="client-gigs">
          <div className="flex flex-wrap gap-2">
            <Link href={`/gigs/new?client=${id}`} className="btn w-full sm:w-fit min-h-12" data-testid="client-add-gig">Add a freelance job</Link>
            <Link href={`/invoices/new?client=${id}`} className="btn btn-ghost w-full sm:w-fit min-h-12" data-testid="client-new-invoice">New invoice</Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="card min-w-0 !p-3"><div className="label">Total earned</div><div className="font-bold break-words" data-testid="client-earned">{rm(g.earned)}</div></div>
            <div className="card min-w-0 !p-3"><div className="label">Still to collect</div><div className="font-bold text-amber break-words" data-testid="client-to-collect">{rm(g.unpaid)}</div></div>
          </div>
          {g.gigs.length === 0 ? (
            <p className="text-sm text-muted" data-testid="client-gigs-empty">No jobs for this client yet.</p>
          ) : (
            <ul className="grid gap-2" data-testid="client-gig-list">
              {g.gigs.map((j) => (
                <li key={j.id}>
                  <Link href={`/gigs/${j.id}/edit`} className="card block !py-3 hover:bg-surface2" data-testid={`client-gig-${j.id}`}>
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold break-words min-w-0">{j.name}</span>
                      <span className="font-semibold shrink-0">{rm(j.payment_amount)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted mt-1.5">
                      <span>{j.shoot_date ? fmtDate(j.shoot_date) : "No date"}</span>
                      <span className={`badge ${j.paid ? "badge-paid" : "badge-overdue"}`}>{j.paid ? "Paid" : "Unpaid"}</span>
                      {j.invoice && <span className="badge badge-sent">{j.invoice.number}</span>}
                      <span className={`badge ${j.photos_handover === "Complete" ? "badge-paid" : "badge-sent"}`}>
                        {j.photos_handover === "Complete" ? "Photos handed over" : "Photos to hand over"}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {g.invoices.length > 0 && (
            <div className="grid gap-2" data-testid="client-invoices">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Invoices</h2>
              <ul className="grid gap-2">
                {g.invoices.map((d) => (
                  <li key={d.id}>
                    <Link href={`/invoices/${d.id}`} className="card block !py-3 hover:bg-surface2" data-testid={`client-invoice-${d.number}`}>
                      <div className="flex items-start justify-between gap-3">
                        <span className="font-semibold">{d.number}</span>
                        <span className="font-semibold shrink-0">{rm(d.total)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted mt-1.5">
                        <span className="badge badge-sent">{d.status}</span>
                        <span>{d.storedStatus === "void" || d.storedStatus === "draft" ? "Not counted" : `Balance ${rm(d.balance)}`}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <details className="card" data-testid="client-more">
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center">More about this client (notes, special dates, tags, to-dos)</summary>
        <div className="mt-2"><ClientCrm clientId={id} /></div>
      </details>
      <ClientForm action={updateClient.bind(null, id)} client={client} kind={kind} />
      <SwitchKindButton id={id} to={freelance ? "own" : "freelance"} blocked={blocked} />
      <DeleteClientButton id={id} />
    </div>
  );
}
