import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { clientLabel, listClients } from "@/lib/clients";
import { BookingForm } from "../BookingForm";

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const [clients, categories] = await Promise.all([listClients(), listCategories()]);
  const cid = Number(sp.client);
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">New booking</h1>
      <BookingForm id={null} clients={clients.map((c) => ({ id: c.id, label: clientLabel(c) }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        initial={{ clientId: clients.some((c) => c.id === cid) ? cid : null, categoryId: null, title: "", status: "confirmed", hasAlbum: false, amendmentRounds: "", dueDate: "", dueTime: "", notes: "", events: [] }} />
    </div>
  );
}
