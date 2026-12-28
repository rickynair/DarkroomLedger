"use client";
import { useState } from "react";
import { rm as fmt } from "@/lib/money";

export type Bar = { key: string; label: string; mine: number; freelance: number };

const compact = (n: number) => (n >= 1_000_000 ? `${Math.round((n / 1_000_000) * 10) / 10}M` : n >= 1000 ? `${Math.round((n / 1000) * 10) / 10}k` : String(n));

function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function EarningsChart({ bars, selected, caption }: { bars: Bar[]; selected: string; caption: string }) {
  const [pick, setPick] = useState(selected);
  const cur = bars.find((b) => b.key === pick) ?? bars[bars.length - 1];
  const max = niceMax(Math.max(...bars.map((b) => b.mine + b.freelance)));
  const W = 320, H = 170, L = 34, B = 22, T = 8, R = 4;
  const ph = H - B - T;
  const slot = (W - L - R) / bars.length;
  const bw = Math.min(26, slot * 0.6);
  const y = (v: number) => T + ph - (v / max) * ph;
  const GAP = 2;
  // At 12+ bars the svg has a minimum width (it scrolls), so it is always scaled up by ~1.8. Otherwise the
  // size steps down as the chart widens. Either way the labels stay at 12px or more on screen.
  const label = bars.length > 7 ? "text-[7px]" : "text-[13px] @[26rem]:text-[10px] @[32rem]:text-[8px]";

  return (
    <figure className="grid gap-3 m-0" data-testid="earnings-chart">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="flex items-baseline justify-between gap-3 flex-wrap" aria-live="polite" data-testid="earnings-readout">
        <span className="text-sm text-muted">{cur.label}</span>
        <span className="font-bold">{fmt(cur.mine + cur.freelance)}</span>
        <span className="text-xs text-muted w-full">My jobs {fmt(cur.mine)} · Freelance {fmt(cur.freelance)}</span>
      </div>
      <div className="@container overflow-x-auto max-w-xl w-full mx-auto"><svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ minWidth: bars.length > 7 ? bars.length * 44 + 40 : undefined }} role="group" aria-label={`${caption}. Select a month for its figures.`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="var(--border)" strokeWidth="1" />
            <text x={L - 4} y={y(max * f) + 4} textAnchor="end" className={label} fill="var(--muted)">{compact(max * f)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = L + slot * i + (slot - bw) / 2;
          const total = b.mine + b.freelance;
          const hMine = (b.mine / max) * ph;
          const hFree = (b.freelance / max) * ph;
          const on = b.key === cur.key;
          return (
            <g key={b.key} role="button" tabIndex={0} data-testid={`bar-${b.key}`} onClick={() => setPick(b.key)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPick(b.key); } }}
              aria-label={`${b.label}: ${fmt(total)}. My jobs ${fmt(b.mine)}, Freelance ${fmt(b.freelance)}`} aria-pressed={on} className="chart-aar" style={{ cursor: "pointer" }}>
              <rect x={L + slot * i} y={T} width={slot} height={ph + B} fill={on ? "var(--surface-2)" : "transparent"} stroke={on ? "var(--border)" : "none"} rx="4" />
              {b.mine > 0 && <rect x={x} y={y(b.mine)} width={bw} height={Math.max(hMine, 1)} rx={b.freelance > 0 ? 0 : 4} fill="var(--chart-b)" />}
              {b.freelance > 0 && <rect x={x} y={y(b.mine + b.freelance)} width={bw} height={Math.max(hFree - (b.mine > 0 ? GAP : 0), 1)} rx="4" fill="var(--chart-a)" />}
              {total === 0 && <rect x={x} y={T + ph - 2} width={bw} height="2" fill="var(--border)" />}
              <text x={x + bw / 2} y={H - 7} textAnchor="middle" className={label} fill={on ? "var(--fg)" : "var(--muted)"} fontWeight={on ? 700 : 400}>{b.key.length === 7 ? b.label.slice(0, 3) : b.label}</text>
            </g>
          );
        })}
      </svg></div>
      <ul className="flex gap-4 text-xs text-muted list-none p-0 m-0" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: "var(--chart-b)" }} /> My jobs</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: "var(--chart-a)" }} /> Freelance</li>
      </ul>
    </figure>
  );
}
