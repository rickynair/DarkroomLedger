import { redirect } from "next/navigation";

// Earnings now lives in Money. Old links and bookmarks land there.
export default async function EarningsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const p = new URLSearchParams({ tab: "earnings" });
  for (const k of ["view", "m", "y", "mode"]) if (sp[k]) p.set(k, sp[k]!);
  redirect(`/money?${p}`);
}
