import { rm } from "@/lib/money";
import type { DocumentFull } from "@/lib/documents";

export function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    Paid: "badge-paid", Accepted: "badge-paid", Sent: "badge-sent", Converted: "badge-sent",
    "Partially Paid": "badge-partial", Overdue: "badge-overdue", Declined: "badge-overdue", Void: "badge-overdue", Draft: "badge-draft",
  };
  return <span data-testid="doc-status" className={`badge ${cls[status] ?? ""}`}>{status}</span>;
}

export function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Events, line items and totals, shared by invoice and quote detail pages. */
export function DocBody({ doc }: { doc: DocumentFull }) {
  const t = doc.totals;
  return (
    <>
      {doc.events.length > 0 && (
        <section className="card grid gap-2">
          <h2 className="font-semibold">Dates &amp; venues</h2>
          <ul className="grid gap-2">
            {doc.events.map((e) => (
              <li key={e.id} className="text-sm">
                <span className="font-medium">{e.label || "Event"}</span> · {fmtDate(e.eventDate)}
                {e.startTime && ` · ${e.startTime}${e.endTime ? `–${e.endTime}` : ""}`}
                {e.venue && <span className="block text-muted">{e.venue}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card grid gap-3">
        <h2 className="font-semibold">Items</h2>
        <ul className="grid gap-3">
          {doc.items.map((i) => (
            <li key={i.id} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="font-medium">{i.description}{i.customised && <span className="badge badge-sent ml-2 align-middle" data-testid="doc-item-customised">Customised</span>}</span>
                <span className="shrink-0">{rm(i.amount)}</span>
              </div>
              <div className="text-muted">{i.qty} × {rm(i.rate)}</div>
              {i.inclusions.length > 0 && (
                <ul className="list-disc pl-5 text-muted mt-1">{i.inclusions.map((x, n) => <li key={n}>{x}</li>)}</ul>
              )}
            </li>
          ))}
        </ul>
        <dl className="border-t border-line pt-3 grid gap-1 text-sm">
          <Row k="Subtotal" v={rm(t.subtotal)} />
          {t.discount > 0 && <Row k={`Discount${doc.discountType === "percent" ? ` (${doc.discountValue}%)` : ""}`} v={`− ${rm(t.discount)}`} />}
          {doc.taxEnabled && <Row k={`Tax (${doc.taxRate}%)`} v={rm(t.tax)} />}
          <div className="flex justify-between font-bold text-base pt-1"><dt>Total</dt><dd data-testid="doc-total">{rm(t.total)}</dd></div>
        </dl>
      </section>
      {(doc.notes || doc.termsText) && (
        <section className="card grid gap-3 text-sm">
          {doc.notes && <div><h2 className="font-semibold mb-1">Notes</h2><p className="whitespace-pre-wrap text-muted">{doc.notes}</p></div>}
          {doc.termsText && <div><h2 className="font-semibold mb-1">Terms &amp; conditions</h2><p className="whitespace-pre-wrap text-muted">{doc.termsText}</p></div>}
        </section>
      )}
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
);
