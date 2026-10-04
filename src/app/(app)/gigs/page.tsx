import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { gigTotals, getYearsWithGigs, listGigs, type Gig } from "@/lib/gigs";
import { rm } from "@/lib/money";

type SP = Promise<{ month?: string; year?: string; sort?: string; saved?: string; deleted?: string }>;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const fmtDate = (d: string | null, t?: string) => {
  if (!d) return "No date";
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1].slice(0, 3)} ${y}${t ? ` ${t}` : ""}`;
};

const PaidBadge = ({ g }: { g: Gig }) => <span className={`badge ${g.paid ? "badge-paid" : "badge-overdue"}`}>{g.paid ? "Paid" : "Unpaid"}</span>;
const HandoverBadge = ({ g }: { g: Gig }) => (
  <span className={`badge ${g.photos_handover === "Complete" ? "badge-paid" : "badge-sent"}`}>Photos {g.photos_handover}</span>
);

export default async function GigsPage({ searchParams }: { searchParams: SP }) {
  await requireSession();
  const sp = await searchParams;
  const month = Number(sp.month) >= 1 && Number(sp.month) <= 12 ? Number(sp.month) : null;
  const year = Number(sp.year) >= 1900 && Number(sp.year) <= 2999 ? Number(sp.year) : null;
  const sort = sp.sort === "asc" ? "asc" : "desc";
  const [gigs, totals, years] = await Promise.all([listGigs({ month, year, sort }), gigTotals({ month, year }), getYearsWithGigs()]);
  const yearOpts = year && !years.includes(year) ? [year, ...years].sort((a, b) => b - a) : years;
  const filtered = !!(month || year);
  const qs = (o: Record<string, string | null>) => {
    const p = new URLSearchParams();
    if (month) p.set("month", String(month));
    if (year) p.set("year", String(year));
    p.set("sort", sort);
    for (const [k, v] of Object.entries(o)) { if (v === null) p.delete(k); else p.set(k, v); }
    return `/gigs?${p}`;
  };

  return (
    <div className="grid grid-cols-1 gap-5 min-w-0">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="page-title">Freelance jobs</h1>
        <Link href="/gigs/new" className="btn" data-testid="gigs-new">New job</Link>
      </div>
      {sp.saved && <p role="status" className="text-ok text-sm" data-testid="gigs-saved">Saved.</p>}
      {sp.deleted && <p role="status" className="text-ok text-sm">Job deleted.</p>}

      <section className="grid grid-cols-3 gap-3" aria-label="Totals">
        <div className="card min-w-0"><div className="label">Total</div><div className="font-bold break-words" data-testid="gigs-total">{rm(totals.total)}</div><div className="text-xs text-muted">{totals.count} job{totals.count === 1 ? "" : "s"}</div></div>
        <div className="card min-w-0"><div className="label">Paid</div><div className="font-bold text-ok break-words" data-testid="gigs-paid-total">{rm(totals.paid)}</div></div>
        <div className="card min-w-0"><div className="label">Unpaid</div><div className="font-bold text-amber break-words" data-testid="gigs-unpaid-total">{rm(totals.unpaid)}</div></div>
      </section>

      <form key={`${month ?? ""}|${year ?? ""}`} method="get" className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto_auto] items-end">
        <input type="hidden" name="sort" value={sort} />
        <div>
          <label className="label" htmlFor="gf-m">Month</label>
          <select id="gf-m" name="month" className="select" defaultValue={month ?? ""} data-testid="gigs-filter-month">
            <option value="">All months</option>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="gf-y">Year</label>
          <select id="gf-y" name="year" className="select" defaultValue={year ?? ""} data-testid="gigs-filter-year">
            <option value="">All years</option>
            {yearOpts.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <button className="btn btn-ghost" data-testid="gigs-filter-apply">Apply</button>
        {filtered && <Link href={`/gigs?sort=${sort}`} className="btn btn-ghost" data-testid="gigs-filter-clear">Clear</Link>}
      </form>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted">Sort by shoot date:</span>
        <Link href={qs({ sort: sort === "asc" ? "desc" : "asc" })} className="btn btn-ghost text-sm" data-testid="gigs-sort">
          {sort === "asc" ? "Oldest first" : "Newest first"}
        </Link>
      </div>

      {gigs.length === 0 ? (
        <div className="card text-sm text-muted grid gap-3 justify-items-start">
          <p>{filtered ? "No jobs match this month and year." : "No freelance jobs yet. Add jobs where you are hired as a main or 2nd shooter."}</p>
          {!filtered && <Link href="/gigs/new" className="btn">New job</Link>}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 md:hidden">
            {gigs.map((g) => (
              <li key={g.id} className="min-w-0">
                <Link href={`/gigs/${g.id}/edit`} className="card block hover:bg-surface2" data-testid={`gig-card-${g.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold break-words">{g.name}</div>
                      <div className="text-xs text-muted break-words">{[g.owner_name, g.shooter_role].filter(Boolean).join(" | ")}</div>
                    </div>
                    <div className="font-semibold text-amber shrink-0">{rm(g.payment_amount)}</div>
                  </div>
                  <div className="text-sm mt-2">{fmtDate(g.shoot_date, g.shoot_time)}{g.location ? ` | ${g.location}` : ""}</div>
                  <div className="flex flex-wrap gap-2 mt-2"><PaidBadge g={g} /><HandoverBadge g={g} /></div>
                  {g.next_action && <div className="text-xs text-muted mt-2 break-words">Next: {g.next_action}{g.due_date ? ` (by ${fmtDate(g.due_date, g.due_time)})` : ""}</div>}
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block card !p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted text-xs">
                <tr><th className="p-3">Date</th><th className="p-3">Job</th><th className="p-3">Role</th><th className="p-3">Location</th><th className="p-3 text-right">Payment</th><th className="p-3">Status</th><th className="p-3">Next action</th><th className="p-3"><span className="sr-only">Edit</span></th></tr>
              </thead>
              <tbody>
                {gigs.map((g) => (
                  <tr key={g.id} className="border-t border-line align-top" data-testid={`gig-row-${g.id}`}>
                    <td className="p-3 whitespace-nowrap">{fmtDate(g.shoot_date, g.shoot_time)}</td>
                    <td className="p-3"><div className="font-semibold">{g.name}</div><div className="text-xs text-muted">{g.owner_name}</div></td>
                    <td className="p-3">{g.shooter_role}</td>
                    <td className="p-3">{g.location}</td>
                    <td className="p-3 text-right whitespace-nowrap">{rm(g.payment_amount)}</td>
                    <td className="p-3"><div className="flex flex-col gap-1 items-start"><PaidBadge g={g} /><HandoverBadge g={g} /></div></td>
                    <td className="p-3 text-xs">{g.next_action}{g.due_date ? <div className="text-muted">by {fmtDate(g.due_date, g.due_time)}</div> : null}</td>
                    <td className="p-3"><Link href={`/gigs/${g.id}/edit`} className="btn btn-ghost" data-testid={`gig-edit-${g.id}`}>Edit</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
