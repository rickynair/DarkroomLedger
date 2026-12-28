import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listBookings, type BookingListRow } from "@/lib/bookings";
import { moveBookingAction } from "../actions";
import { todayKL } from "@/lib/dates";
import { fmtDate } from "../../invoices/ui";
import { query } from "@/lib/db";
import { shootsByMonth, MONTHS_SHORT } from "@/lib/earnings";
import { HBars, ShootColumns } from "@/components/charts/Charts";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The stage Board and the busy-months chart: tucked away under More, not deleted. */
export default async function BoardPage() {
  await requireSession();
  const year = Number(todayKL().slice(0, 4));
  const [rows, shoots, stages] = await Promise.all([
    listBookings(),
    shootsByMonth(year),
    query<{ status: string; n: number }>("select status, count(*)::int n from bookings where status in ('enquiry','confirmed','shot','editing','delivered') group by 1"),
  ]);
  const FUNNEL = ["enquiry", "confirmed", "shot", "editing", "delivered"] as const;
  return (
    <div className="grid gap-4 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Board</h1>
        <Link href="/own" className="btn btn-ghost" data-testid="view-list">Own jobs list</Link>
      </div>
      <details className="card" data-testid="bookings-charts">
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Busy months &amp; pipeline</summary>
        <div className="grid gap-4 mt-2">
          <div><h2 className="label">Shoots per month, {year}</h2><ShootColumns rows={shoots} labels={MONTHS_SHORT} /></div>
          <div>
            <h2 className="label">Where my jobs are now</h2>
            <HBars testid="pipeline-funnel" ariaLabel="My jobs by stage"
              rows={FUNNEL.map((f) => { const n = stages.find((s) => s.status === f)?.n ?? 0; return { label: cap(f), value: n, text: String(n) }; })} />
          </div>
        </div>
      </details>
      <Board rows={rows} />
    </div>
  );
}

const STAGES = ["enquiry", "confirmed", "shot", "editing", "delivered"] as const;

/** Each stage as a column-like block; every card has one-tap buttons to move it a stage forward or back. */
function Board({ rows }: { rows: BookingListRow[] }) {
  return (
    <div className="grid gap-4" data-testid="booking-board">
      {STAGES.map((st, i) => {
        const here = rows.filter((b) => b.status === st);
        return (
          <section key={st} aria-label={cap(st)} className="grid gap-2" data-testid={`board-${st}`}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{cap(st)} · {here.length}</h2>
            {here.length === 0 ? <p className="text-xs text-muted">Nothing here.</p> : (
              <ul className="grid gap-2 md:grid-cols-2 list-none p-0 m-0">
                {here.map((b) => (
                  <li key={b.id} className="card !p-3 grid gap-2" data-testid={`board-card-${b.id}`}>
                    <Link href={`/bookings/${b.id}`} className="grid gap-0.5">
                      <span className="font-semibold break-words">{b.title}</span>
                      <span className="text-xs text-muted">{b.clientName || "No client"}{b.nextEventDate ? ` · ${fmtDate(b.nextEventDate)}` : ""}</span>
                    </Link>
                    <div className="flex gap-2">
                      {i > 0 && (
                        <form action={moveBookingAction} className="flex-1"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value={STAGES[i - 1]} />
                          <button className="btn btn-ghost w-full" data-testid={`board-back-${b.id}`}>← {cap(STAGES[i - 1])}</button></form>
                      )}
                      {i < STAGES.length - 1 && (
                        <form action={moveBookingAction} className="flex-1"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value={STAGES[i + 1]} />
                          <button className="btn w-full" data-testid={`board-next-${b.id}`}>{cap(STAGES[i + 1])} →</button></form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

