import { redirect } from "next/navigation";

// Freelance jobs now live in the Bookings screen (Freelance tab). Old links and bookmarks land there.
export default async function GigsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const p = new URLSearchParams({ tab: "freelance" });
  const m = Number(sp.month), y = Number(sp.year);
  if (m >= 1 && m <= 12 && y >= 1900 && y <= 2999) p.set("ym", `${y}-${String(m).padStart(2, "0")}`);
  redirect(`/bookings?${p}`);
}
