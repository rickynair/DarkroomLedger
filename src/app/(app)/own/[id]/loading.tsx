/** Placeholder in the shape of the job page. */
export default function Loading() {
  const bar = "rounded-lg bg-surface2";
  return (
    <div role="status" data-testid="job-loading">
      <span className="sr-only">Loading the job</span>
      <div className="grid gap-3 motion-safe:animate-pulse" aria-hidden="true">
        <div className="flex justify-between gap-3"><div className={`${bar} h-8 w-48`} /><div className={`${bar} h-11 w-11`} /></div>
        <div className={`${bar} h-4 w-32`} />
        <div className="grid gap-3 xl:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="card grid gap-2"><div className={`${bar} h-4 w-1/3`} /><div className={`${bar} h-4 w-3/4`} /><div className={`${bar} h-4 w-1/2`} /></div>)}
        </div>
      </div>
    </div>
  );
}
