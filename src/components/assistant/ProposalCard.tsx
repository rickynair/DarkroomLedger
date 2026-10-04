import { rm } from "@/lib/money";
import type { ProposalSummary } from "@/lib/assistant/proposals";

const fmt = (d: string | null) => {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

export function ProposalBody({ s }: { s: ProposalSummary }) {
  return (
    <div className="grid gap-3 text-sm">
      <h3 className="font-semibold">{s.title}</h3>
      {s.kind === "document" && (
        <>
          <div className="text-muted">
            <span data-testid="card-client" className="text-fg">{s.client.name}</span>{s.client.isNew && <span className="badge badge-sent ml-2">New client</span>}
            {s.category && <div>{s.category}{s.booking ? ` · Booking: ${s.booking}` : ""}</div>}
            <div>Issue {fmt(s.issueDate)} · Due {fmt(s.dueDate)}</div>
          </div>
          {s.events.length > 0 && (
            <ul className="grid gap-1">
              {s.events.map((e, i) => <li key={i}>{e.label || "Event"} · {fmt(e.date)}{e.start ? ` · ${e.start}${e.end ? `–${e.end}` : ""}` : ""}{e.venue ? ` · ${e.venue}` : ""}</li>)}
            </ul>
          )}
          <ul className="grid gap-2 border-t border-line pt-2">
            {s.items.map((i, n) => (
              <li key={n}>
                <div className="flex justify-between gap-3"><span>{i.description}{i.customised && <span className="badge badge-sent ml-2">Customised</span>}</span><span className="shrink-0">{rm(i.amount)}</span></div>
                <div className="text-muted">{i.qty} × {rm(i.rate)}</div>
                {i.inclusions.length > 0 && <ul className="list-disc pl-5 text-muted">{i.inclusions.map((x, k) => <li key={k}>{x}</li>)}</ul>}
              </li>
            ))}
          </ul>
          <dl className="grid gap-1 border-t border-line pt-2">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{rm(s.subtotal)}</dd></div>
            {s.discount.amount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount{s.discount.type === "percent" ? ` (${s.discount.value}%)` : ""}</dt><dd>− {rm(s.discount.amount)}</dd></div>}
            {s.tax.enabled && <div className="flex justify-between"><dt className="text-muted">Tax ({s.tax.rate}%)</dt><dd>{rm(s.tax.amount)}</dd></div>}
            <div className="flex justify-between font-bold text-base"><dt>Total</dt><dd data-testid="card-total">{rm(s.total)}</dd></div>
          </dl>
          {s.stages.length > 0 && (
            <ul className="grid gap-1 border-t border-line pt-2" data-testid="card-stages">
              {s.stages.map((st, i) => <li key={i} className="flex justify-between gap-3"><span>{st.label} · due {fmt(st.dueDate)}</span><span className="shrink-0">{rm(st.amount)}</span></li>)}
            </ul>
          )}
          {s.notes && <p className="text-muted whitespace-pre-wrap">{s.notes}</p>}
        </>
      )}
      {s.kind === "payment" && (
        <dl className="grid gap-1">
          <Row k="Invoice" v={`${s.number} · ${s.client}`} />
          <Row k="Amount" v={rm(s.amount)} />
          <Row k="Date" v={fmt(s.paidDate)} />
          {s.method && <Row k="Method" v={s.method} />}
          {s.stage && <Row k="Stage" v={s.stage} />}
          <Row k="Balance" v={`${rm(s.balanceBefore)} → ${rm(s.balanceAfter)}`} />
        </dl>
      )}
      {s.kind === "convert" && <p className="text-muted">{s.quoteNumber} · {s.client} · {rm(s.total)}. A new draft invoice will be created.</p>}
      {s.kind === "client" && (
        <dl className="grid gap-1">
          <Row k="Name" v={[s.client.name, s.client.name2].filter(Boolean).join(" & ")} />
          {s.client.company && <Row k="Company" v={s.client.company} />}
          {s.client.email && <Row k="Email" v={s.client.email} />}
          {s.client.phone && <Row k="Phone" v={s.client.phone} />}
          {s.client.address && <Row k="Address" v={s.client.address} />}
        </dl>
      )}
      {s.warnings.length > 0 && (
        <ul className="grid gap-1 border border-amber/40 rounded-lg p-2 text-amber" data-testid="card-warnings" aria-label="Warnings">
          {s.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}
        </ul>
      )}
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>;
