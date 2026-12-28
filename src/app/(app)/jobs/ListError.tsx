"use client";
/** Shared error.tsx body for the section lists. */
export default function ListError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="card grid gap-3 justify-items-center text-center py-10" role="alert" data-testid="list-error">
      <h1 className="font-semibold">Couldn&apos;t load your jobs</h1>
      <p className="text-sm text-muted">Your data is safe. Check your connection and try again.</p>
      <button type="button" className="btn" onClick={() => retry()}>Try again</button>
    </div>
  );
}
