import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getBooking } from "@/lib/bookings";
import { listAllCategories, listCategories } from "@/lib/catalog";
import { clientLabel, listClients } from "@/lib/clients";
import { BookingForm } from "../../BookingForm";

export default async function EditBookingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const b = await getBooking(Number(id));
  if (!b) notFound();
  const [clients, activeCats] = await Promise.all([listClients(), listCategories()]);
  const categories = [...activeCats];
  if (b.categoryId && !categories.some((c) => c.id === b.categoryId)) {
    const kept = (await listAllCategories()).find((c) => c.id === b.categoryId);
    if (kept) categories.push(kept);
  }
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">Edit booking</h1>
      <BookingForm id={b.id} clients={clients.map((c) => ({ id: c.id, label: clientLabel(c) }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        initial={{
          clientId: b.clientId, categoryId: b.categoryId, title: b.title, status: b.status, hasAlbum: b.hasAlbum,
          amendmentRounds: b.amendmentRounds, dueDate: b.dueDate ?? "", dueTime: b.dueTime, notes: b.notes, followUpDate: b.followUpDate ?? "", expectedAmount: b.expectedAmount, depositPercent: b.depositPercent, depositDue: b.depositDue ?? "", balanceDue: b.balanceDue ?? "",
          events: b.events.map((e) => ({ label: e.label, eventDate: e.eventDate ?? "", startTime: e.startTime ?? "", endTime: e.endTime ?? "", venue: e.venue, crew: e.crew, notes: e.notes })),
        }} />
    </div>
  );
}
