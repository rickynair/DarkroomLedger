import { KindDot } from "./KindDot";

const R = 52, C = 2 * Math.PI * R, GAP = 3;

/** This month's shoots as a two-part ring with the total inside, and a legend that names each number. */
export function ShootRing({ freelance, own }: { freelance: number; own: number }) {
  const total = freelance + own;
  const gap = freelance && own ? GAP : 0;
  let start = 0;
  const arcs = [{ n: freelance, color: "var(--chart-a)" }, { n: own, color: "var(--chart-b)" }].flatMap(({ n, color }) => {
    if (!n) return [];
    const len = (n / total) * C;
    const arc = { color, dash: Math.max(len - gap, 1), offset: -(start + gap / 2) };
    start += len;
    return [arc];
  });
  const noun = total === 1 ? "shoot" : "shoots";
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3" data-testid="home-ring">
      <svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label={`${total} ${noun}`} className="shrink-0">
        {total === 0 && <circle cx="64" cy="64" r={R} fill="none" stroke="var(--border)" strokeWidth="14" />}
        {/* The mask sweeps round once, so both arcs draw as one line. */}
        <mask id="ring-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128">
          <circle className="ring-draw" style={{ "--ring-length": C } as React.CSSProperties} cx="64" cy="64" r={R} fill="none" stroke="white" strokeWidth="16" strokeDasharray={C} />
        </mask>
        <g transform="rotate(-90 64 64)" mask={total ? "url(#ring-mask)" : undefined}>
          {arcs.map((a) => <circle key={a.color} cx="64" cy="64" r={R} fill="none" stroke={a.color} strokeWidth="14" strokeDasharray={`${a.dash} ${C - a.dash}`} strokeDashoffset={a.offset} />)}
        </g>
        <text x="64" y="64" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--fg)" data-testid="home-ring-total">{total}</text>
        <text x="64" y="83" textAnchor="middle" fontSize="13" fill="var(--muted)">{noun}</text>
      </svg>
      <ul className="grid gap-2 list-none p-0 m-0 text-sm min-w-32" aria-label="Shoots by kind">
        {([["freelance", "Freelance", freelance], ["own", "Own", own]] as const).map(([kind, label, n]) => (
          <li key={kind} className="flex items-center gap-2" data-testid={`home-count-${kind}`}>
            <KindDot kind={kind} className="size-3" />
            <span className="grow">{label}</span>
            <span className="font-semibold tabular-nums">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
