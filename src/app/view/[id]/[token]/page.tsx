/* eslint-disable @next/next/no-img-element -- logo and QR are data URLs */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { rm } from "@/lib/money";
import { PDF_FOOTER } from "@/lib/brand";
import { clientView } from "./data";
import { AcceptQuote, CopyButton } from "./controls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your document", robots: { index: false, follow: false }, referrer: "no-referrer" };

const fmtDate = (d: string | null) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "font-bold text-base" : "text-sm"}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

export default async function ClientViewPage({ params }: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await params;
  const v = await clientView(id, token);
  if (!v) notFound();
  const kind = v.isInvoice ? "Invoice" : "Quotation";
  const pay = v.pay;
  // More than one payment still to come: lead with the next one, so the amount and the due date belong together.
  const next = pay?.next && pay.next.amount < v.balance ? pay.next : null;
  const headline = !v.isInvoice ? "Total" : next ? `Next payment (${next.label})` : v.balance > 0 ? "Amount due" : "Balance";
  const payRows = pay
    ? [
        { key: "bank", label: "Bank", value: pay.bank, copy: false },
        { key: "name", label: "Account name", value: pay.accountName, copy: false },
        { key: "account", label: "Account no", value: pay.accountNo, copy: true },
        { key: "duitnow", label: "DuitNow ID", value: pay.duitnowId, copy: true },
        { key: "reference", label: "Payment reference", value: pay.reference, copy: true },
      ].filter((r) => r.value)
    : [];

  return (
    <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 md:py-10 grid gap-4 content-start" data-testid="client-view">
      <header className="flex flex-col items-center gap-2 text-center parallax-head" data-testid="view-header">
        {v.business.logo && <img src={v.business.logo} alt="" width={v.business.width} height={v.business.height} className="max-w-full h-auto rounded-md bg-white p-2 box-content" />}
        <p className="font-bold text-lg">{v.business.name}</p>
      </header>

      <section className="card grid gap-3" aria-labelledby="view-title">
        <div>
          <h1 id="view-title" className="page-title">{kind} <span data-testid="view-number">{v.number}</span></h1>
          {v.clientName && <p className="text-sm text-muted">For {v.clientName}</p>}
        </div>
        <div>
          <p className="text-sm text-muted">{headline}</p>
          <p className="text-3xl font-bold tabular-nums" data-testid="view-amount">{rm(!v.isInvoice ? v.total : next ? next.amount : v.balance)}</p>
          {next && <p className="text-sm text-muted">{rm(v.balance)} left to pay in total</p>}
          {v.isInvoice && v.balance <= 0 && <p className="text-ok font-semibold" data-testid="view-paid">Paid in full. Thank you.</p>}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-muted">Issued</dt><dd className="font-semibold">{fmtDate(v.issueDate)}</dd></div>
          {v.dueDate && <div><dt className="text-muted">{v.isInvoice ? "Due" : "Valid until"}</dt><dd className="font-semibold">{fmtDate(v.dueDate)}</dd></div>}
        </dl>
        {v.events.length > 0 && (
          <ul className="grid gap-1 text-sm border-t border-line pt-3">
            {v.events.map((e, i) => (
              <li key={i}>
                <span className="font-semibold">{e.label ? `${e.label}: ` : ""}{fmtDate(e.date)}</span>
                {e.venue && <span className="text-muted"> · {e.venue}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {v.accepted && <p className="card font-semibold text-ok" role="status" data-testid="view-accepted">Quotation accepted. Thank you, we will be in touch.</p>}
      {v.expired && <p className="card text-sm" data-testid="view-expired">This quotation was valid until {fmtDate(v.dueDate)}. Message us for an updated one.</p>}
      {v.declined && <p className="card text-sm">This quotation is closed. Message us if you would like to go ahead.</p>}
      {v.canAccept && <AcceptQuote id={id} token={token} version={v.version} number={v.number} total={rm(v.total)} hasTerms={!!v.terms} />}

      {v.gallery && (
        <a href={v.gallery} target="_blank" rel="noopener noreferrer" className="btn w-full" data-testid="view-gallery">Open your photo gallery</a>
      )}

      {pay && (payRows.length > 0 || pay.qr) && (
        <section className="card grid gap-3" aria-labelledby="view-pay" data-testid="view-pay">
          <h2 id="view-pay" className="font-bold">How to pay</h2>
          {pay.qr && (
            <figure className="grid justify-items-center gap-1">
              <img src={pay.qr} alt="DuitNow QR code" width={200} height={200} className="size-[200px] object-contain rounded-lg bg-white p-2" />
              <figcaption className="text-sm text-muted">Scan to pay with DuitNow</figcaption>
            </figure>
          )}
          <dl className="grid">
            {payRows.map((r) => (
              <div key={r.key} className="flex items-center justify-between gap-3 min-h-11 border-t border-line py-1">
                <div className="min-w-0">
                  <dt className="text-xs text-muted">{r.label}</dt>
                  <dd className="font-semibold break-all" data-testid={`view-${r.key}`}>{r.value}</dd>
                </div>
                {r.copy && <CopyButton value={r.value} label={r.label.toLowerCase()} testid={`view-copy-${r.key}`} />}
              </div>
            ))}
          </dl>
          {pay.notes && <p className="text-sm text-muted whitespace-pre-line">{pay.notes}</p>}
        </section>
      )}

      <section className="card grid gap-3" aria-labelledby="view-items">
        <h2 id="view-items" className="font-bold">Items</h2>
        <ul className="grid">
          {v.items.map((it, i) => (
            <li key={i} className="flex justify-between gap-3 border-t border-line py-2" data-testid="view-item">
              <div className="min-w-0">
                <p className="font-semibold">{it.description}</p>
                {it.qty !== 1 && <p className="text-sm text-muted">{it.qty} x {rm(it.rate)}</p>}
                {it.inclusions.length > 0 && (
                  <ul className="list-disc pl-4 text-sm text-muted">{it.inclusions.map((x, k) => <li key={k}>{x}</li>)}</ul>
                )}
              </div>
              <p className="whitespace-nowrap tabular-nums">{rm(it.amount)}</p>
            </li>
          ))}
        </ul>
        <dl className="grid gap-1 border-t border-line pt-3">
          {(v.discount > 0 || v.tax > 0) && <Row label="Subtotal" value={rm(v.subtotal)} />}
          {v.discount > 0 && <Row label={v.discountLabel} value={`- ${rm(v.discount)}`} />}
          {v.tax > 0 && <Row label={v.taxLabel} value={rm(v.tax)} />}
          <Row label="Total" value={rm(v.total)} strong />
          {v.isInvoice && v.credited > 0 && <Row label="Credit / adjustment" value={`- ${rm(v.credited)}`} />}
          {v.isInvoice && <Row label="Amount paid" value={rm(v.paid)} />}
          {v.isInvoice && <Row label="Balance due" value={rm(v.balance)} strong />}
        </dl>
      </section>

      {v.stages.length > 0 && (
        <section className="card grid gap-2" aria-labelledby="view-schedule" data-testid="view-schedule">
          <h2 id="view-schedule" className="font-bold">Payment schedule</h2>
          <ul>
            {v.stages.map((s, i) => {
              const status = s.outstanding <= 0 ? "Paid" : s.paid > 0 ? "Partial" : "Unpaid";
              return (
                <li key={i} className="flex items-center justify-between gap-3 border-t border-line py-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{s.label}</p>
                    <p className="text-sm text-muted">{s.dueDate ? `Due ${fmtDate(s.dueDate)}` : "No due date"}</p>
                  </div>
                  <div className="text-right">
                    <p className="whitespace-nowrap tabular-nums">{rm(s.amount)}</p>
                    <span className={`badge ${status === "Paid" ? "badge-paid" : status === "Partial" ? "badge-partial" : ""}`}>{status}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {v.terms && (
        <details className="card !py-1" data-testid="view-terms">
          <summary className="min-h-11 flex items-center cursor-pointer font-bold">
            Terms &amp; conditions
          </summary>
          <p className="text-sm text-muted whitespace-pre-line pb-3">{v.terms}</p>
        </details>
      )}

      <a href={v.pdfPath} download={`${v.number}.pdf`} className={`btn w-full ${v.canAccept || v.gallery ? "btn-ghost" : ""}`} data-testid="view-pdf">Download PDF</a>

      <footer className="text-center text-sm text-muted grid gap-1">
        {(v.business.phone || v.business.email) && <p>Questions? {[v.business.phone, v.business.email].filter(Boolean).join(" · ")}</p>}
        <p className="text-xs">{PDF_FOOTER}</p>
      </footer>
    </main>
  );
}
