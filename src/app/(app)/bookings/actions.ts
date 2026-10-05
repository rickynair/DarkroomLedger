"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError, createBookingFromDocument } from "@/lib/documents";
import { deleteBooking, markDelivered, saveBooking, saveDelivery, setAlbumStatus, toggleChecklistStep } from "@/lib/bookings";

export type BookingActionState = { error?: string; ok?: string } | null;

const fail = (e: unknown): BookingActionState => {
  if (e instanceof DocError) return { error: e.message };
  throw e;
};

export async function saveBookingAction(id: number | null, _prev: BookingActionState, fd: FormData): Promise<BookingActionState> {
  await requireSession();
  let payload: unknown;
  try { payload = JSON.parse(String(fd.get("payload") ?? "")); } catch { return { error: "Could not read the form. Please try again." }; }
  let saved: { id: number };
  try { saved = await saveBooking(id, payload); } catch (e) { return fail(e); }
  revalidatePath("/bookings");
  redirect(`/bookings/${saved.id}`);
}

export async function toggleStepAction(bookingId: number, key: string, value: boolean): Promise<BookingActionState> {
  await requireSession();
  try { await toggleChecklistStep(bookingId, key, value); } catch (e) { return fail(e); }
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/bookings");
  return null;
}

export async function saveDeliveryAction(bookingId: number, _prev: BookingActionState, fd: FormData): Promise<BookingActionState> {
  await requireSession();
  try {
    await saveDelivery(bookingId, {
      deliveredDate: String(fd.get("deliveredDate") ?? ""),
      galleryUrl: String(fd.get("galleryUrl") ?? ""),
      albumStatus: String(fd.get("albumStatus") ?? "none"),
      albumNotes: String(fd.get("albumNotes") ?? ""),
    });
  } catch (e) { return fail(e); }
  revalidatePath(`/bookings/${bookingId}`); revalidatePath("/bookings");
  return { ok: "Saved." };
}

export async function setAlbumStatusAction(bookingId: number, status: string): Promise<BookingActionState> {
  await requireSession();
  try { await setAlbumStatus(bookingId, status); } catch (e) { return fail(e); }
  revalidatePath(`/bookings/${bookingId}`); revalidatePath("/bookings");
  return null;
}

export async function markDeliveredAction(bookingId: number): Promise<BookingActionState> {
  await requireSession();
  try { await markDelivered(bookingId); } catch (e) { return fail(e); }
  revalidatePath(`/bookings/${bookingId}`); revalidatePath("/bookings"); revalidatePath("/");
  return { ok: "Marked as delivered." };
}

export async function deleteBookingAction(id: number): Promise<BookingActionState> {
  await requireSession();
  await deleteBooking(id);
  revalidatePath("/bookings");
  redirect("/bookings");
}

export async function createBookingFromDocumentAction(docId: number): Promise<BookingActionState> {
  await requireSession();
  let bid: number;
  try { bid = await createBookingFromDocument(docId); } catch (e) { return fail(e); }
  revalidatePath("/bookings"); revalidatePath(`/invoices/${docId}`); revalidatePath(`/quotes/${docId}`);
  redirect(`/bookings/${bid}`);
}
