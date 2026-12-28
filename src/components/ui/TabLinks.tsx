import Link from "next/link";

/** Segmented tabs that are links, each with its count. */
export function TabLinks({ label, tabs, current, testid }: {
  label: string; tabs: { id: string; label: string; count: number; href: string }[]; current: string | null; testid: string;
}) {
  return (
    <nav aria-label={label} className="seg grid auto-cols-fr grid-flow-col gap-1 p-1 rounded-[.6rem] bg-surface2 border border-line" data-testid={testid}>
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} scroll={false} aria-current={current === t.id ? "page" : undefined} data-testid={`${testid}-${t.id}`}
          className={`min-h-11 min-w-0 px-1 flex flex-wrap items-center justify-center gap-x-1.5 rounded-lg text-sm leading-tight text-center transition-colors ${current === t.id ? "bg-accent-solid text-[color:var(--on-accent)] font-semibold" : "text-muted hover:text-fg"}`}>
          <span>{t.label}</span><span className="tabular-nums text-xs">{t.count}</span>
        </Link>
      ))}
    </nav>
  );
}
