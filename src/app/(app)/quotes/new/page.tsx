import { requireSession } from "@/lib/auth";
import { DocumentForm } from "../../invoices/DocumentForm";
import { getBookingPrefill } from "@/lib/bookings";
import { blankInitial, loadFormData } from "../../invoices/formData";

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ client?: string; booking?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const data = await loadFormData();
  const cid = Number(sp.client);
  const clientId = data.clients.some((c) => c.id === cid) ? cid : null;
  const initial = blankInitial("quote", clientId);
  const bid = Number(sp.booking);
  const pre = Number.isInteger(bid) && bid > 0 ? await getBookingPrefill(bid) : null;
  if (pre) {
    initial.bookingId = pre.bookingId;
    if (pre.clientId && data.clients.some((c) => c.id === pre.clientId)) initial.clientId = pre.clientId;
    if (pre.categoryId && data.catalogs[pre.categoryId]) {
      initial.categoryId = pre.categoryId;
      initial.termsText = data.catalogs[pre.categoryId].terms;
    }
    initial.events = pre.events;
    if (pre.package && pre.expectedAmount) initial.items = [{
      description: pre.package.name, qty: "1", rate: String(pre.expectedAmount),
      inclusions: pre.package.inclusions, catalogItemId: pre.package.id, customised: false,
    }];
  }
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">New quote</h1>
      <DocumentForm type="quote" id={null} number={null} initial={initial} {...data} />
    </div>
  );
}
