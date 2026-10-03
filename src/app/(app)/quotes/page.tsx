import { requireSession } from "@/lib/auth";
import { DocList } from "../invoices/DocList";

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  return <DocList type="quote" q={sp.q?.trim() ?? ""} status={sp.status?.trim() ?? ""} />;
}
