import Link from "next/link";
import { listDocuments, type DocType } from "@/lib/documents";
import { rm } from "@/lib/money";
import { StatusBadge, fmtDate } from "./ui";
import { ActionButton } from "./ActionButton";
import { payInFullAction } from "./actions";

const STATUSES: Record<DocType, string[]> = {
  invoice: ["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Void"],
  quote: ["Draft", "Sent", "Accepted", "Declined", "Converted", "Void"],
};

export async function DocList({ type, q, status }: { type: DocType; q: string; status: string }) {
  const base = type === "invoice" ? "/invoices" : "/quotes";
  const rows = await listDocuments({ type, search: q, status: status || null });
  const href = (s: string) => `${base}?${new URLSearchParams({ ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`;
  const chip = (active: boolean) =>
    `min-h-11 px-3 inline-flex items-center rounded-full border text-sm ${active ? "border-amber text-amber bg-surface2" : "border-line text-muted"}`;
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">{type === "invoice" ? "Invoices" : "Quotes"}</h1>
        <Link href={`${base}/new`} data-testid="doc-new" className="btn">New {type}</Link>
      </div>
      <div role="tablist" aria-label="Document type" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {([["invoice", "/invoices", "Invoices"], ["quote", "/quotes", "Quotes"]] as const).map(([t, h, label]) => (
          <Link key={t} role="tab" aria-selected={type === t} href={h} data-testid={`doc-tab-${t}`}
            className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${type === t ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>{label}</Link>
        ))}
      </div>
      {type === "invoice" && (
        <Link href="/reminders" data-testid="doc-reminders-link" className="text-sm text-amber underline min-h-11 inline-flex items-center justify-self-start">
          WhatsApp reminders &rsaquo;
        </Link>
      )}
      <form role="search" className="flex gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="doc-search" className="sr-only">Search</label>
        <input id="doc-search" name="q" type="search" defaultValue={q} data-testid="doc-search" placeholder="Search number or client" className="input" />
        <button className="btn btn-ghost shrink-0" type="submit">Search</button>
      </form>
      <div className="flex gap-2 flex-wrap" aria-label="Filter by status">
        <Link href={href("")} className={chip(!status)}>All</Link>
        {STATUSES[type].map((s) => <Link key={s} href={href(s)} className={chip(status.toLowerCase() === s.toLowerCase())}>{s}</Link>)}
      </div>
      {rows.length === 0 ? (
        <div className="card text-center py-10" data-testid="docs-empty">
          <p className="text-muted">{q || status ? "Nothing matches your filters." : `No ${type}s yet.`}</p>
          {!q && !status && <Link href={`${base}/new`} className="btn mt-4">Create your first {type}</Link>}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="doc-list">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} data-testid={`doc-card-${r.id}`} className="card block hover:bg-surface2">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{r.number}</span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="text-sm mt-1">{r.clientName || <span className="text-muted">No client</span>}</div>
                <div className="flex justify-between text-sm text-muted mt-2">
                  <span>{fmtDate(r.issueDate)}</span>
                  <span>
                    {rm(r.total)}
                    {type === "invoice" && r.balance > 0 && r.paid > 0 && ` · ${rm(r.balance)} due`}
                  </span>
                </div>
              </Link>
              {type === "invoice" && r.balance > 0 && r.storedStatus !== "draft" && r.storedStatus !== "void" && (
                <div className="mt-1">
                  <ActionButton action={payInFullAction.bind(null, r.id)} label={`Mark paid in full (${rm(r.balance)})`} className="btn btn-ghost w-full" testid={`doc-quickpay-${r.id}`}
                    confirmText={`Record ${rm(r.balance)} received today on ${r.number}?`} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
