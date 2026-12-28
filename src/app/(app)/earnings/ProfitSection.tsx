import Link from "next/link";
import { rm } from "@/lib/money";
import { marginPct, monthLabel, type ProfitMonth } from "@/lib/earnings";

const compact = (n: number) => (Math.abs(n) >= 1_000_000 ? `${Math.round((n / 1_000_000) * 10) / 10}M` : Math.abs(n) >= 1000 ? `${Math.round((n / 1000) * 10) / 10}k` : String(Math.round(n)));

/** One bar per month for profit; blue above zero, orange below (the same two chart colours as the income chart). */
function ProfitBars({ rows, selected, caption }: { rows: ProfitMonth[]; selected?: string; caption: string }) {
  const W = 320, H = 150, L = 34, B = 22, T = 10, R = 4;
  const lo = Math.min(0, ...rows.map((r) => r.profit));
  const hi = Math.max(0, ...rows.map((r) => r.profit));
  const span = hi - lo || 100;
  const ph = H - B - T;
  const y = (v: number) => T + ph - ((v - lo) / span) * ph;
  const slot = (W - L - R) / rows.length;
  const bw = Math.min(26, slot * 0.6);
  return (
    <figure className="m-0 grid gap-2" data-testid="profit-chart">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="overflow-x-auto max-w-xl w-full mx-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ minWidth: rows.length > 7 ? rows.length * 44 + 40 : undefined }} role="img" aria-label={caption}>
          {[hi, lo].filter((v, i, a) => v !== 0 && a.indexOf(v) === i).map((v) => (
            <text key={v} x={L - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">{compact(v)}</text>
          ))}
          <text x={L - 4} y={y(0) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">0</text>
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--border)" strokeWidth="1" />
          {rows.map((r, i) => {
            const x = L + slot * i + (slot - bw) / 2;
            const top = y(Math.max(r.profit, 0));
            const h = Math.max(Math.abs(y(r.profit) - y(0)), r.profit === 0 ? 0 : 1);
            const on = r.ym === selected;
            return (
              <g key={r.ym} data-testid={`profit-bar-${r.ym}`}>
                <title>{`${monthLabel(r.ym)}: profit ${rm(r.profit)}`}</title>
                {on && <rect x={L + slot * i} y={T} width={slot} height={ph + B} fill="var(--surface-2)" stroke="var(--border)" rx="4" />}
                {r.profit === 0 ? <rect x={x} y={y(0) - 1} width={bw} height="2" fill="var(--border)" />
                  : <rect x={x} y={r.profit >= 0 ? top : y(0)} width={bw} height={h} rx="3" fill={r.profit >= 0 ? "var(--chart-a)" : "var(--chart-b)"} />}
                <text x={x + bw / 2} y={H - 7} textAnchor="middle" fontSize="9" fill={on ? "var(--fg)" : "var(--muted)"} fontWeight={on ? 700 : 400}>{monthLabel(r.ym).slice(0, 3)}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

const Stat = ({ k, v, testid, tone }: { k: string; v: string; testid: string; tone?: string }) => (
  <div className="grid gap-0.5"><div className="text-xs text-muted">{k}</div><div className={`font-semibold ${tone ?? ""}`} data-testid={testid}>{v}</div></div>
);

/** Profit = received (jobs + freelance) - booking costs paid - other expenses. Shown under the income chart. */
export function ProfitSection({ rows, totals, selected, periodLabel, caption, toPay }: {
  rows: ProfitMonth[]; totals: { received: number; costs: number; expenses: number; profit: number };
  selected?: string; periodLabel: string; caption: string; toPay: { total: number; count: number };
}) {
  const margin = marginPct(totals.profit, totals.received);
  return (
    <>
      <section className="card grid gap-3" aria-label="Profit" data-testid="profit-card">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">Profit · {periodLabel}</h2>
          <span className={`text-2xl font-bold ${totals.profit < 0 ? "text-badtext" : ""}`} data-testid="profit-total">{rm(totals.profit)}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat k="Received" v={rm(totals.received)} testid="profit-received" />
          <Stat k="Costs paid" v={rm(totals.costs)} testid="profit-costs" />
          <Stat k="Expenses" v={rm(totals.expenses)} testid="profit-expenses" />
          <Stat k="Margin" v={margin == null ? "—" : `${margin}%`} testid="profit-margin" />
        </div>
        <p className="text-xs text-muted">Received (including freelance jobs) minus costs paid on bookings and other expenses. Costs count when they are paid.</p>
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm" data-testid="profit-topay-row">
          <span className="text-muted">Still to pay{toPay.count > 0 ? ` (${toPay.count} cost${toPay.count === 1 ? "" : "s"})` : ""}</span>
          <span className="font-semibold text-amber" data-testid="profit-topay">{rm(toPay.total)}</span>
        </div>
        <Link href="/earnings/expenses" className="btn btn-ghost" data-testid="earnings-expenses-link">Add or view expenses</Link>
      </section>
      <section className="card"><ProfitBars rows={rows} selected={selected} caption={caption} /></section>
      <details className="text-sm" data-testid="profit-table">
        <summary className="cursor-pointer text-muted min-h-11 flex items-center">View profit as table</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted text-xs"><tr><th className="py-2 pr-3">Month</th><th className="py-2 pr-3 text-right">Received</th><th className="py-2 pr-3 text-right">Costs</th><th className="py-2 pr-3 text-right">Expenses</th><th className="py-2 text-right">Profit</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.ym} className="border-t border-line"><td className="py-2 pr-3">{monthLabel(r.ym)}</td><td className="py-2 pr-3 text-right">{rm(r.total)}</td><td className="py-2 pr-3 text-right">{rm(r.costs)}</td><td className="py-2 pr-3 text-right">{rm(r.expenses)}</td><td className="py-2 text-right font-semibold">{rm(r.profit)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
