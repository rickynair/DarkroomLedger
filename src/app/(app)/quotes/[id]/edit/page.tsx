import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { DocumentForm } from "../../../invoices/DocumentForm";
import { docToInitial, loadFormData } from "../../../invoices/formData";

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc || doc.docType !== "quote") notFound();
  if (doc.storedStatus === "converted")
    return (
      <div className="card max-w-xl grid gap-3">
        <p>This quote was converted to an invoice and can no longer be edited.</p>
        <Link href={`/quotes/${doc.id}`} className="btn btn-ghost">Back to quote</Link>
      </div>
    );
  if (doc.storedStatus === "void")
    return (
      <div className="card max-w-xl grid gap-3">
        <p>This quote has been voided and can no longer be edited.</p>
        <Link href={`/quotes/${doc.id}`} className="btn btn-ghost">Back to quote</Link>
      </div>
    );
  const data = await loadFormData(doc.categoryId);
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">Edit {doc.number}</h1>
      <DocumentForm type="quote" id={doc.id} number={doc.number} initial={docToInitial(doc)} {...data} />
    </div>
  );
}
