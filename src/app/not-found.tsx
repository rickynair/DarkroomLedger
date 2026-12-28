/** Public pages (a client's old or mistyped link) and unknown addresses. Says nothing about what exists. */
export default function NotFound() {
  return (
    <main className="flex-1 grid place-items-center px-4 py-10">
      <div className="card grid gap-2 max-w-md text-center" data-testid="not-found">
        <h1 className="page-title">This link isn&apos;t working</h1>
        <p className="text-sm text-muted">It may be out of date or incomplete. Please ask for a new one.</p>
      </div>
    </main>
  );
}
