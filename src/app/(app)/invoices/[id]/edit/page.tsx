import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { DocumentForm } from "../../../invoices/DocumentForm";
import { docToInitial, loadFormData } from "../../../invoices/formData";

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc || doc.docType !== "invoice") notFound();
  const data = await loadFormData(doc.categoryId);
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">Edit {doc.number}</h1>
      <DocumentForm type="invoice" id={doc.id} number={doc.number} initial={docToInitial(doc)} {...data} />
    </div>
  );
}
