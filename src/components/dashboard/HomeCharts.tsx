import { rm } from "@/lib/money";
import type { AgeBucket } from "@/lib/earnings";

/** "RM 30,034" (no cents) for compact figures. */
const whole = (n: number) => rm(Math.round(n)).replace(/\.00$/, "");
const pctOf = (v: number, max: number) => (max > 0 ? Math.max(Math.round((v / max) * 100), v > 0 ? 3 : 0) : 0);

/** One horizontal bar: received so far against the yearly target. The numbers are printed, so colour is never the only cue. */
export function YearBar({ year, received, target, pct }: { year: number; received: number; target: number | null; pct: number | null }) {
  const fill = target ? Math.min(100, pctOf(received, target)) : 0;
  return (
    <div className="grid gap-1.5" data-testid="year-progress">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-muted">{year} so far</span>
        <span className="font-bold" data-testid="year-received">{rm(received)}</span>
      </div>
      {target ? (
        <>
          <div role="img" aria-label={`${pct}% of the ${rm(target)} target`} className="h-3 rounded-full bg-surface2 border border-line overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${fill}%`, background: "var(--chart-a)" }} />
          </div>
          <p className="text-xs text-muted" data-testid="year-target-line">{pct! < 100 ? `${rm(target - received)} to go` : "Target reached"}</p>
        </>
      ) : null}
    </div>
  );
}

/** Money in vs money still owed, as one two-part bar with the figures beside it. */
export function CashBar({ received, owed }: { received: number; owed: number }) {
  const total = received + owed;
  const a = total > 0 ? Math.round((received / total) * 100) : 0;
  return (
    <div className="grid gap-1.5" data-testid="cash-bar">
      <div role="img" aria-label={`Received ${rm(received)}, still owed ${rm(owed)}`} className="flex h-3 rounded-full overflow-hidden border border-line bg-surface2 gap-0.5">
        {received > 0 && <div style={{ width: `${a}%`, background: "var(--chart-a)" }} className="h-full" />}
        {owed > 0 && <div style={{ width: `${100 - a}%`, background: "repeating-linear-gradient(45deg, var(--muted) 0 2px, transparent 2px 5px)" }} className="h-full" />}
      </div>
      <ul className="flex justify-between gap-3 text-xs list-none p-0 m-0">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: "var(--chart-a)" }} /> Received {rm(received)}</li>
        <li className="flex items-center gap-1.5" data-testid="cash-owed"><span className="size-2.5 rounded-sm border border-muted" /> Still owed {rm(owed)}</li>
      </ul>
    </div>
  );
}

/** Invoice balances by how late they are. One hue, darker = later; every row has its amount in text. */
export function AgeingBars({ buckets }: { buckets: AgeBucket[] }) {
  const max = Math.max(...buckets.map((b) => b.amount));
  const shade = [0.35, 0.55, 0.78, 1];
  if (max <= 0) return <p className="text-sm text-muted" data-testid="ageing-empty">No unpaid invoices.</p>;
  return (
    <ul className="grid gap-2 list-none p-0 m-0" aria-label="Unpaid invoices by days late" data-testid="ageing">
      {buckets.map((b, i) => (
        <li key={b.key} className="grid gap-0.5" data-testid={`age-${b.key}`}>
          <div className="flex justify-between text-xs"><span className="text-muted">{b.label}{b.count ? ` · ${b.count}` : ""}</span><span className="font-semibold">{rm(b.amount)}</span></div>
          <div className="h-2.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pctOf(b.amount, max)}%`, background: "var(--amber)", opacity: shade[i] }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** "RM 24,560.40" with the cents muted, like a balance. Plain text content stays "RM 24,560.40". */
export function BigAmount({ value, className = "", decClass = "opacity-50" }: { value: number; className?: string; decClass?: string }) {
  const t = rm(value);
  const i = t.lastIndexOf(".");
  return <span className={className}><span>{i < 0 ? t : t.slice(0, i)}</span>{i >= 0 && <span className={decClass}>{t.slice(i)}</span>}</span>;
}

/** The yearly goal as a card that overlaps the hero: icon tile, title, figures, percentage and a progress bar. */
export function GoalCard({ year, received, target, pct, icon }: { year: number; received: number; target: number | null; pct: number | null; icon: React.ReactNode }) {
  const fill = target ? Math.min(100, pctOf(received, target)) : 0;
  return (
    <div className="grid gap-3" data-testid="year-progress">
      <div className="flex items-center gap-3">
        <span className="size-11 rounded-xl grid place-items-center shrink-0 bg-accent-solid text-[color:var(--on-accent)]">{icon}</span>
        <div className="min-w-0 grow">
          <div className="font-bold truncate">{year} so far</div>
          <div className="text-sm text-muted"><span data-testid="year-received">{whole(received)}</span>{target ? ` of ${whole(target)}` : ""}</div>
        </div>
        {target ? <div className="text-xl font-bold shrink-0" data-testid="year-pct">{pct}%</div> : null}
      </div>
      {target ? (
        <>
          <div role="img" aria-label={`${pct}% of the ${rm(target)} target`} className="h-2.5 rounded-full bg-surface2 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${fill}%`, background: "var(--fg)" }} />
          </div>
          <p className="text-xs text-muted" data-testid="year-target-line">{pct! < 100 ? `${rm(target - received)} to go` : "Target reached"}</p>
        </>
      ) : null}
    </div>
  );
}
