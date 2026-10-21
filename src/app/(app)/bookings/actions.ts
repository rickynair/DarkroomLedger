"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError, createBookingFromDocument } from "@/lib/documents";
import { forgetLinks, linkImported, syncBooking } from "@/lib/google/sync";
import { query } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { BOOKING_STATUSES, deleteBooking, markDelivered, saveBooking, saveDelivery, setAlbumStatus, toggleChecklistStep } from "@/lib/bookings";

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
  // Google Calendar (best effort, never blocks the save). A booking added from a calendar entry is linked to it instead of creating a second one.
  let cal = "";
  const calId = String(fd.get("cal_id") ?? ""), calEv = String(fd.get("cal_ev") ?? "");
  if (id == null && calId && calEv) cal = (await linkImported("booking", saved.id, calId, calEv, 0)) ? "linked" : "";
  else {
    const r = await syncBooking(saved.id);
    cal = r.skipped ? "" : r.ok ? (r.created ? "created" : "updated") : "failed";
  }
  revalidatePath("/bookings");
  revalidatePath("/calendar");
  redirect(`/bookings/${saved.id}${cal ? `?cal=${cal}` : ""}`);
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
  await forgetLinks("booking", id); // the Google entries stay; removing them is a separate, explicit button on the booking page
  await deleteBooking(id);
  revalidatePath("/bookings");
  revalidatePath("/calendar");
  redirect("/bookings");
}

export async function createBookingFromDocumentAction(docId: number): Promise<BookingActionState> {
  await requireSession();
  let bid: number;
  try { bid = await createBookingFromDocument(docId); } catch (e) { return fail(e); }
  revalidatePath("/bookings"); revalidatePath(`/invoices/${docId}`); revalidatePath(`/quotes/${docId}`);
  redirect(`/bookings/${bid}`);
}

/** Board: move a job to another stage in one tap. Reaching "delivered" stamps the delivery date once. */
export async function moveBookingAction(fd: FormData) {
  await requireSession();
  const id = Number(fd.get("id")); const to = String(fd.get("to"));
  if (!Number.isInteger(id) || !(BOOKING_STATUSES as readonly string[]).includes(to)) return;
  await query("update bookings set status = $2, delivered_date = case when $2 = 'delivered' and delivered_date is null then $3::date else delivered_date end, updated_at = now() where id = $1", [id, to, todayKL()]);
  revalidatePath("/bookings"); revalidatePath("/");
}
