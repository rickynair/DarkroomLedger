import { requireSession } from "@/lib/auth";
import { DocumentForm } from "../../invoices/DocumentForm";
import { getBookingPrefill } from "@/lib/bookings";
import { getDepositDefaults } from "@/lib/deposit";
import { blankInitial, loadFormData } from "../../invoices/formData";

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string; booking?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const [data, depositDefaults] = await Promise.all([loadFormData(), getDepositDefaults()]);
  const cid = Number(sp.client);
  const clientId = data.clients.some((c) => c.id === cid) ? cid : null;
  const initial = blankInitial("invoice", clientId);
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
    if (pre.expectedAmount) initial.items = [{
      description: pre.package?.name ?? pre.title, qty: "1", rate: String(pre.expectedAmount),
      inclusions: pre.package?.inclusions ?? [], catalogItemId: pre.package?.id ?? null, customised: false,
    }];
    // The job has a payment plan (under More details): start the invoice with that deposit and balance.
    if (pre.schedule) {
      const lastShoot = pre.events.map((e) => e.eventDate).sort().pop() ?? "";
      initial.stages = [
        { id: null, label: "Booking deposit", amountType: "percent", amountValue: String(pre.schedule.percent), dueDate: pre.schedule.depositDue ?? "" },
        { id: null, label: "Balance", amountType: "percent", amountValue: String(Math.round((100 - pre.schedule.percent) * 100) / 100), dueDate: pre.schedule.balanceDue ?? lastShoot },
      ];
    }
  }
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">New invoice</h1>
      <DocumentForm type="invoice" id={null} number={null} initial={initial} {...data} depositDefaults={depositDefaults} />
    </div>
  );
}
