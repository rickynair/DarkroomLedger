/** Placeholder in the shape of a section list, shown while it loads. */
export function ListSkeleton() {
  const bar = "rounded-lg bg-surface2";
  return (
    <div className="grid gap-4" role="status" data-testid="list-loading">
      <span className="sr-only">Loading jobs</span>
      <div className="grid gap-4 motion-safe:animate-pulse" aria-hidden="true">
        <div className="flex justify-between gap-3"><div className={`${bar} h-8 w-32`} /><div className={`${bar} h-11 w-24`} /></div>
        <div className={`${bar} h-11 max-w-2xl`} />
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3].map((i) => <div key={i} className="card grid gap-2"><div className={`${bar} h-4 w-3/4`} /><div className={`${bar} h-4 w-1/2`} /><div className={`${bar} h-4 w-1/3`} /></div>)}
        </div>
      </div>
    </div>
  );
}
