import { redirect } from "next/navigation";

// Bookings now live in Jobs (own jobs). Old links and bookmarks land there.
export default async function BookingsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (sp.view === "board") redirect("/bookings/board");
  const p = new URLSearchParams({ kind: sp.tab === "freelance" ? "freelance" : "own" });
  for (const k of ["q", "status", "ym", "filter", "saved", "deleted", "cal", "gig"]) if (sp[k]) p.set(k, sp[k]!);
  redirect(`/jobs?${p}`);
}
