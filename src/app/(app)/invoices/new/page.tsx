import { requireSession } from "@/lib/auth";
import { DocumentForm } from "../../invoices/DocumentForm";
import { blankInitial, loadFormData } from "../../invoices/formData";

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const data = await loadFormData();
  const cid = Number(sp.client);
  const clientId = data.clients.some((c) => c.id === cid) ? cid : null;
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">New invoice</h1>
      <DocumentForm type="invoice" id={null} number={null} initial={blankInitial("invoice", clientId)} {...data} />
    </div>
  );
}
