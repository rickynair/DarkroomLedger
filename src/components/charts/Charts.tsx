import { rm } from "@/lib/money";

const compact = (n: number) => (n >= 1_000_000 ? `${Math.round((n / 1_000_000) * 10) / 10}M` : n >= 1000 ? `${Math.round((n / 1000) * 10) / 10}k` : String(Math.round(n)));
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// SVG text scales with the chart, so the size steps down as the chart gets wider: never under 12px on screen.
// Needs an `@container` around the svg.
const LABEL = "text-[13px] @[26rem]:text-[10px] @[32rem]:text-[8px]";

/** Same pair as Home: Freelance = chart-a, Own = chart-b. */
export const OWN = "var(--chart-b)";
export const FREE = "var(--chart-a)";
/** Charts with a single series. */
const MAIN = "var(--chart-a)";

/** Two lines over 12 months: this year (solid) and last year (dashed). `thisYear` stops at the current month. */
export function TrendLines({ thisYear, lastYear, labels, yearLabel, lastLabel }: { thisYear: (number | null)[]; lastYear: number[]; labels: string[]; yearLabel: string; lastLabel: string }) {
  const W = 320, H = 170, L = 34, B = 22, T = 10, R = 8;
  const vals = [...thisYear.filter((v): v is number => v != null), ...lastYear];
  const max = niceMax(Math.max(0, ...vals));
  const x = (i: number) => L + ((W - L - R) / 11) * i;
  const y = (v: number) => T + (H - B - T) * (1 - v / max);
  const line = (a: (number | null)[]) => a.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ");
  const last = thisYear.reduce<number>((acc, v, i) => (v != null ? i : acc), -1);
  return (
    <figure className="@container grid gap-2 m-0" data-testid="trend-chart">
      <figcaption className="sr-only">Money received each month, {yearLabel} compared with {lastLabel}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-xl mx-auto" role="img" aria-label={`${yearLabel} against ${lastLabel}, monthly money received`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="var(--border)" />
            <text x={L - 4} y={y(max * f) + 4} textAnchor="end" className={LABEL} fill="var(--muted)">{compact(max * f)}</text>
          </g>
        ))}
        {labels.map((m, i) => i % 2 === 0 && <text key={m} x={x(i)} y={H - 7} textAnchor={i === 0 ? "start" : "middle"} className={LABEL} fill="var(--muted)">{m}</text>)}
        <polyline points={line(lastYear)} fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="4 3" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={line(thisYear)} fill="none" stroke={MAIN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {last >= 0 && thisYear[last] != null && <circle cx={x(last)} cy={y(thisYear[last]!)} r="4" fill={MAIN} stroke="var(--surface)" strokeWidth="2" />}
      </svg>
      <ul className="flex gap-4 text-xs text-muted list-none p-0 m-0" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2" style={{ borderColor: MAIN }} /> {yearLabel}</li>
        <li className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed border-muted" /> {lastLabel}</li>
      </ul>
    </figure>
  );
}

/** One bar split in two parts (own vs freelance), with both figures printed. */
export function SplitBar({ aLabel, a, bLabel, b, money = true }: { aLabel: string; a: number; bLabel: string; b: number; money?: boolean }) {
  const total = a + b;
  const pct = total > 0 ? Math.round((a / total) * 100) : 0;
  const f = (n: number) => (money ? rm(n) : String(n));
  return (
    <div className="grid gap-1.5" data-testid="split-bar">
      <div role="img" aria-label={`${aLabel} ${f(a)}, ${bLabel} ${f(b)}`} className="flex h-3.5 rounded-full overflow-hidden border border-line bg-surface2 gap-0.5">
        {a > 0 && <div style={{ width: `${pct}%`, background: OWN }} />}
        {b > 0 && <div style={{ width: `${100 - pct}%`, background: FREE }} />}
      </div>
      <ul className="flex justify-between gap-3 text-xs list-none p-0 m-0">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: OWN }} /> {aLabel} {f(a)}{total > 0 ? ` (${pct}%)` : ""}</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: FREE }} /> {bLabel} {f(b)}{total > 0 ? ` (${100 - pct}%)` : ""}</li>
      </ul>
    </div>
  );
}

export type HRow = { label: string; value: number; text: string; sub?: string; color?: string };

/** Horizontal bars, label and figure on the row above each bar. One colour unless a row sets its own. */
export function HBars({ rows, testid, ariaLabel }: { rows: HRow[]; testid: string; ariaLabel: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="grid gap-3 list-none p-0 m-0" aria-label={ariaLabel} data-testid={testid}>
      {rows.map((r) => (
        <li key={r.label} className="grid gap-1">
          <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{r.label}</span><span className="font-semibold shrink-0">{r.text}</span></div>
          {r.sub && <div className="text-xs text-muted -mt-0.5">{r.sub}</div>}
          <div className="h-2.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 2 : 0)}%`, background: r.color ?? MAIN }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Stacked columns of counts per month (own + freelance). The busiest month is outlined. */
export function ShootColumns({ rows, labels }: { rows: { ym: string; mine: number; freelance: number }[]; labels: string[] }) {
  const W = 320, H = 150, L = 22, B = 20, T = 14, R = 4;
  const totals = rows.map((r) => r.mine + r.freelance);
  const maxV = Math.max(1, ...totals);
  const peak = Math.max(...totals) > 0 ? totals.indexOf(Math.max(...totals)) : -1;
  const slot = (W - L - R) / rows.length, bw = Math.min(18, slot * 0.62);
  const h = (v: number) => (v / maxV) * (H - B - T);
  return (
    <figure className="@container grid gap-2 m-0" data-testid="shoot-chart">
      <figcaption className="sr-only">Number of shoots each month</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-xl mx-auto" role="img" aria-label={`Shoots per month. Busiest: ${peak >= 0 ? `${labels[peak]} with ${totals[peak]}` : "none yet"}`}>
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--border)" />
        {rows.map((r, i) => {
          const x = L + slot * i + (slot - bw) / 2;
          const hm = h(r.mine), hf = h(r.freelance);
          return (
            <g key={r.ym}>
              {i === peak && <rect x={x - 3} y={H - B - hm - hf - 2} width={bw + 6} height={hm + hf + 2} rx="4" fill="none" stroke="var(--amber)" strokeWidth="1.5" />}
              {r.mine > 0 && <rect x={x} y={H - B - hm} width={bw} height={hm} rx={r.freelance > 0 ? 0 : 3} fill={OWN} />}
              {r.freelance > 0 && <rect x={x} y={H - B - hm - hf} width={bw} height={Math.max(hf - (r.mine > 0 ? 2 : 0), 1)} rx="3" fill={FREE} />}
              {totals[i] > 0 && <text x={x + bw / 2} y={H - B - hm - hf - 4} textAnchor="middle" className={LABEL} fill="var(--fg)">{totals[i]}</text>}
              <text x={x + bw / 2} y={H - 6} textAnchor="middle" className={LABEL} fill="var(--muted)">{labels[i].slice(0, 1)}</text>
            </g>
          );
        })}
      </svg>
      <ul className="flex gap-4 text-xs text-muted list-none p-0 m-0" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: OWN }} /> My jobs</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: FREE }} /> Freelance</li>
        {peak >= 0 && <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border" style={{ borderColor: "var(--amber)" }} /> Busiest: {labels[peak]}</li>}
      </ul>
    </figure>
  );
}

/** Twelve small columns of one series (money per month). The latest month is the strongest; every value is also in the aria text. */
export function MiniMonths({ months, labels }: { months: { ym: string; total: number }[]; labels: string[] }) {
  const W = 320, H = 90, B = 16, T = 6;
  const max = Math.max(1, ...months.map((m) => m.total));
  const slot = W / months.length, bw = Math.min(16, slot * 0.6);
  return (
    <div className="@container max-w-xl">
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" data-testid="client-months"
      aria-label={`Money received per month: ${months.map((m) => `${labels[Number(m.ym.slice(5)) - 1]} ${rm(m.total)}`).join(", ")}`}>
      <line x1="0" x2={W} y1={H - B} y2={H - B} stroke="var(--border)" />
      {months.map((m, i) => {
        const h = (m.total / max) * (H - B - T);
        const x = slot * i + (slot - bw) / 2;
        return (
          <g key={m.ym}>
            {m.total > 0 ? <rect x={x} y={H - B - h} width={bw} height={Math.max(h, 2)} rx="3" fill={MAIN} /> : <rect x={x} y={H - B - 2} width={bw} height="2" fill="var(--border)" />}
            <text x={x + bw / 2} y={H - 4} textAnchor="middle" className="text-[15px] @[26rem]:text-[10px] @[32rem]:text-[8px]" fill="var(--muted)">{labels[Number(m.ym.slice(5)) - 1].slice(0, 1)}</text>
          </g>
        );
      })}
    </svg>
    </div>
  );
}
