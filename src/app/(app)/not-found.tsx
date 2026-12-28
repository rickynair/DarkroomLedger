import Link from "next/link";

/** Inside the app, so the bars and the theme stay. */
export default function NotFound() {
  return (
    <div className="card grid gap-3 justify-items-start max-w-xl" data-testid="not-found">
      <h1 className="page-title">This page isn&apos;t here</h1>
      <p className="text-sm text-muted">It may have been deleted, or the link is out of date.</p>
      <Link href="/" className="btn">Go to Home</Link>
    </div>
  );
}
