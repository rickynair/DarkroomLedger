import Link from "next/link";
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
  if (doc.storedStatus === "void")
    return (
      <div className="card max-w-xl grid gap-3" data-testid="edit-void-blocked">
        <p>This invoice has been voided and can no longer be edited.</p>
        <Link href={`/invoices/${doc.id}`} className="btn btn-ghost">Back to invoice</Link>
      </div>
    );
  const data = await loadFormData(doc.categoryId);
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">Edit {doc.number}</h1>
      {doc.storedStatus !== "draft" && (
        <div className="card text-sm grid gap-2" data-testid="sent-edit-warning">
          <p>This invoice has been sent. If the client has already seen it, consider a revised or add-on invoice instead.</p>
          <p className="flex flex-wrap gap-x-4">
            <Link href={`/invoices/${doc.id}`} className="text-amber underline min-h-11 inline-flex items-center">Create revised invoice or add extra charge</Link>
          </p>
        </div>
      )}
      <DocumentForm type="invoice" id={doc.id} number={doc.number} initial={docToInitial(doc)} {...data} />
    </div>
  );
}
