import { redirect } from "next/navigation";

// Invoices now live in Money. Old links and bookmarks land there (search and status filters are kept).
export default async function InvoicesRedirect({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const sp = await searchParams;
  const p = new URLSearchParams({ tab: "invoices" });
  if (sp.q) p.set("q", sp.q);
  if (sp.status) p.set("status", sp.status);
  redirect(`/money?${p}`);
}
