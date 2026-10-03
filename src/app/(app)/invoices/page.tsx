import { requireSession } from "@/lib/auth";
import { DocList } from "../invoices/DocList";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  return <DocList type="invoice" q={sp.q?.trim() ?? ""} status={sp.status?.trim() ?? ""} />;
}
