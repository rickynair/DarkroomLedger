import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listVendors } from "@/lib/costs";
import { waLink } from "@/lib/whatsapp";
import { VendorForm } from "./VendorForm";

export default async function VendorsPage() {
  await requireSession();
  const vendors = await listVendors();
  return (
    <div className="grid gap-4 min-w-0">
      <div>
        <Link href="/bookings" className="text-sm text-muted underline min-h-11 inline-flex items-center">Back to bookings</Link>
        <h1 className="page-title">People I pay</h1>
        <p className="text-sm text-muted">Freelancers, editors and vendors. Pick them by name when you add a cost to a booking.</p>
      </div>
      <section className="card" aria-label="Add a person">
        <details open={vendors.length === 0}>
          <summary className="cursor-pointer font-semibold min-h-11 flex items-center" data-testid="vendor-add-toggle">Add a person</summary>
          <VendorForm />
        </details>
      </section>
      {vendors.length === 0 ? (
        <p className="text-sm text-muted" data-testid="vendors-empty">No one yet.</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2" data-testid="vendor-list">
          {vendors.map((v) => {
            const wa = waLink(v.phone);
            return (
              <li key={v.id} className={`card min-w-0 grid gap-1 ${v.active ? "" : "opacity-70"}`} data-testid={`vendor-row-${v.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold break-words min-w-0" data-testid="vendor-row-name">{v.name}</span>
                  {!v.active && <span className="badge shrink-0" data-testid="vendor-archived">Archived</span>}
                </div>
                {v.defaultRole && <div className="text-sm text-muted break-words">{v.defaultRole}</div>}
                <div className="flex flex-wrap gap-x-4 text-sm">
                  {v.phone && (wa
                    ? <a href={wa} target="_blank" rel="noopener noreferrer" className="underline min-h-11 inline-flex items-center" data-testid="vendor-whatsapp">WhatsApp {v.phone}</a>
                    : <span className="min-h-11 inline-flex items-center text-muted">{v.phone}</span>)}
                  {v.email && <a href={`mailto:${v.email}`} className="underline min-h-11 inline-flex items-center break-all">{v.email}</a>}
                </div>
                {v.notes && <p className="text-sm text-muted break-words m-0">{v.notes}</p>}
                <details>
                  <summary className="cursor-pointer text-sm text-muted min-h-11 flex items-center" data-testid="vendor-edit">Edit</summary>
                  <VendorForm vendor={v} />
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
