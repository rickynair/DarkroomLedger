import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listAudit } from "@/lib/audit";

const fmtAt = (d: Date) =>
  d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const { rows, total, page, pages } = await listAudit({ q, page: Number(sp.page) || 1 });
  const href = (p: number) => `/settings/activity?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <div className="grid gap-4 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Activity log</h1>
        <Link href="/settings" className="btn btn-ghost">Settings</Link>
      </div>
      <form role="search" className="flex gap-2">
        <label htmlFor="act-q" className="sr-only">Invoice number</label>
        <input id="act-q" name="q" type="search" defaultValue={q} placeholder="Filter by number, e.g. INV-0001" className="input" data-testid="activity-filter" />
        <button className="btn btn-ghost shrink-0" type="submit">Filter</button>
      </form>
      {rows.length === 0 ? (
        <div className="card text-center py-8 text-muted" data-testid="activity-empty">{q ? "No activity for that number." : "Nothing recorded yet."}</div>
      ) : (
        <ul className="grid gap-2" data-testid="activity-list">
          {rows.map((r) => (
            <li key={r.id} className="card grid gap-1 text-sm" data-testid="activity-row" data-action={r.action}>
              <div className="flex justify-between gap-3 text-xs text-muted">
                <span>{fmtAt(r.at)}</span><span className="truncate">{r.actor_email ?? "system"}</span>
              </div>
              <p>{r.summary}</p>
              {(r.before != null || r.after != null) && (
                <details>
                  <summary className="cursor-pointer min-h-11 flex items-center text-xs text-muted">Details</summary>
                  <pre className="text-xs whitespace-pre-wrap break-words text-muted">{JSON.stringify({ before: r.before, after: r.after }, null, 2)}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="flex items-center justify-between gap-3 text-sm" aria-label="Pages">
          {page > 1 ? <Link href={href(page - 1)} className="btn btn-ghost">Newer</Link> : <span />}
          <span className="text-muted">Page {page} of {pages} · {total} entries</span>
          {page < pages ? <Link href={href(page + 1)} className="btn btn-ghost">Older</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
