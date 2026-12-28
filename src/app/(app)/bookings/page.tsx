import { redirect } from "next/navigation";

// Bookings are listed under /own. Old links and bookmarks land there.
export default async function BookingsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (sp.view === "board") redirect("/bookings/board");
  const p = new URLSearchParams();
  // Old links used ?status= for the booking stage and ?category= for the category id.
  const STAGES = ["enquiry", "confirmed", "shot", "editing", "delivered", "closed", "cancelled"];
  if (sp.status && STAGES.includes(sp.status)) p.set("stage", sp.status);
  else if (sp.status) p.set("status", sp.status);
  if (sp.category && Number(sp.category) > 0) p.set("cat", String(Number(sp.category)));
  for (const k of ["q", "ym", "filter", "saved", "deleted", "cal", "gig"]) if (sp[k]) p.set(k, sp[k]!);
  redirect(`/${sp.tab === "freelance" ? "freelance" : "own"}${p.size ? `?${p}` : ""}`);
}
