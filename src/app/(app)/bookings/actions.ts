"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { DocError, createBookingFromDocument } from "@/lib/documents";
import { forgetLinks, linkImported, syncBooking } from "@/lib/google/sync";
import { query } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import {
  BOOKING_STATUSES, cancelBooking, deleteBooking, duplicateBooking, restoreStage, saveBooking, saveDeliveryDetails, saveFollowUp, saveMoney, saveNotes, saveWhen,
  setAlbumStatus, setDelivered, toggleChecklistStep, type StageSnapshot,
} from "@/lib/bookings";

export type BookingActionState = { error?: string; ok?: string } | null;
export type SectionResult = { error?: string; cal?: "" | "updated" | "failed" };

const fail = (e: unknown): BookingActionState => {
  if (e instanceof DocError) return { error: e.message };
  throw e;
};

/** Google Calendar after a save (best effort, never blocks it). A booking added from a calendar entry is linked to it instead of creating a second one. */
async function syncAfterSave(id: number, isNew: boolean, fd: FormData): Promise<string> {
  const calId = String(fd.get("cal_id") ?? ""), calEv = String(fd.get("cal_ev") ?? "");
  let cal: string;
  if (isNew && calId && calEv) cal = (await linkImported("booking", id, calId, calEv, 0)) ? "linked" : "";
  else {
    const r = await syncBooking(id);
    cal = r.skipped ? "" : r.ok ? (r.created ? "created" : "updated") : "failed";
  }
  revalidatePath("/own", "layout");
  revalidatePath("/calendar");
  return cal;
}

const readPayload = (fd: FormData): { payload?: unknown; error?: string } => {
  try { return { payload: JSON.parse(String(fd.get("payload") ?? "")) }; } catch { return { error: "Could not read the form. Please try again." }; }
};

export async function saveBookingAction(id: number | null, _prev: BookingActionState, fd: FormData): Promise<BookingActionState> {
  await requireSession();
  const { payload, error } = readPayload(fd);
  if (error) return { error };
  let saved: { id: number };
  try { saved = await saveBooking(id, payload); } catch (e) { return fail(e); }
  const cal = await syncAfterSave(saved.id, id == null, fd);
  redirect(`/own/${saved.id}${cal ? `?cal=${cal}` : ""}`);
}

/** The short "New own job" sheet: a picked client, or a new one (name and phone) created with the job. */
export async function createOwnJobAction(_prev: BookingActionState, fd: FormData): Promise<BookingActionState> {
  await requireSession();
  const { payload, error } = readPayload(fd);
  if (error) return { error };
  const name = String(fd.get("client_name") ?? "").trim(), phone = String(fd.get("client_phone") ?? "").trim();
  if (name.length > 120 || phone.length > 40) return { error: "That client name or phone number is too long." };
  let saved: { id: number };
  try { saved = await saveBooking(null, payload, name ? { name, phone } : undefined); } catch (e) { return fail(e); }
  if (name) revalidatePath("/clients");
  revalidatePath("/");
  const cal = await syncAfterSave(saved.id, true, fd);
  redirect(`/own/${saved.id}?${cal ? `cal=${cal}` : "saved=1"}`);
}

/* One section of the job page at a time. */
async function section(id: number, save: () => Promise<void>, calendar = false): Promise<SectionResult> {
  await requireSession();
  try { await save(); } catch (e) { if (e instanceof DocError) return { error: e.message }; throw e; }
  let cal: SectionResult["cal"] = "";
  if (calendar) {
    const r = await syncBooking(id);
    cal = r.skipped ? "" : r.ok ? "updated" : "failed";
    revalidatePath("/calendar");
  }
  revalidatePath("/own", "layout"); revalidatePath("/");
  return { cal };
}
export async function saveWhenAction(id: number, raw: unknown) { return section(id, () => saveWhen(id, raw), true); }
export async function saveMoneyAction(id: number, raw: unknown) { return section(id, () => saveMoney(id, raw)); }
export async function saveDeliveryDetailsAction(id: number, raw: unknown) { return section(id, () => saveDeliveryDetails(id, raw)); }
export async function saveNotesAction(id: number, notes: string) { return section(id, () => saveNotes(id, notes), true); }
export async function saveFollowUpAction(id: number, date: string) { return section(id, () => saveFollowUp(id, date)); }

/** "Photos delivered" and "Cancel job" return what was there before, for Undo. */
export async function setDeliveredAction(id: number, on: boolean): Promise<{ error?: string; prev?: StageSnapshot }> {
  await requireSession();
  let prev: StageSnapshot;
  try { prev = await setDelivered(id, on); } catch (e) { if (e instanceof DocError) return { error: e.message }; throw e; }
  revalidatePath("/own", "layout"); revalidatePath("/");
  return { prev };
}

export async function cancelBookingAction(id: number): Promise<{ error?: string; prev?: StageSnapshot }> {
  await requireSession();
  let prev: StageSnapshot;
  try { prev = await cancelBooking(id); } catch (e) { if (e instanceof DocError) return { error: e.message }; throw e; }
  await syncBooking(id);
  revalidatePath("/own", "layout"); revalidatePath("/"); revalidatePath("/calendar");
  return { prev };
}

export async function restoreStageAction(id: number, prev: StageSnapshot): Promise<void> {
  await requireSession();
  await restoreStage(id, prev);
  await syncBooking(id);
  revalidatePath("/own", "layout"); revalidatePath("/"); revalidatePath("/calendar");
}

export async function duplicateBookingAction(id: number): Promise<BookingActionState> {
  await requireSession();
  let copy: number;
  try { copy = await duplicateBooking(id); } catch (e) { return fail(e); }
  revalidatePath("/own", "layout"); revalidatePath("/");
  redirect(`/own/${copy}`);
}

export async function toggleStepAction(bookingId: number, key: string, value: boolean): Promise<BookingActionState> {
  await requireSession();
  try { await toggleChecklistStep(bookingId, key, value); } catch (e) { return fail(e); }
  revalidatePath(`/own/${bookingId}`);
  revalidatePath("/own");
  return null;
}

export async function setAlbumStatusAction(bookingId: number, status: string): Promise<BookingActionState> {
  await requireSession();
  try { await setAlbumStatus(bookingId, status); } catch (e) { return fail(e); }
  revalidatePath(`/own/${bookingId}`); revalidatePath("/own");
  return null;
}

export async function deleteBookingAction(id: number): Promise<BookingActionState> {
  await requireSession();
  await forgetLinks("booking", id); // the Google entries stay; removing them is a separate, explicit button on the booking page
  await deleteBooking(id);
  revalidatePath("/own");
  revalidatePath("/calendar");
  redirect("/own");
}

export async function createBookingFromDocumentAction(docId: number): Promise<BookingActionState> {
  await requireSession();
  let bid: number;
  try { bid = await createBookingFromDocument(docId); } catch (e) { return fail(e); }
  revalidatePath("/own"); revalidatePath(`/invoices/${docId}`); revalidatePath(`/quotes/${docId}`);
  redirect(`/own/${bid}`);
}

/** Board: move a job to another stage in one tap. Reaching "delivered" stamps the delivery date once. */
export async function moveBookingAction(fd: FormData) {
  await requireSession();
  const id = Number(fd.get("id")); const to = String(fd.get("to"));
  if (!Number.isInteger(id) || !(BOOKING_STATUSES as readonly string[]).includes(to)) return;
  await query("update bookings set status = $2, delivered_date = case when $2 = 'delivered' and delivered_date is null then $3::date else delivered_date end, updated_at = now() where id = $1", [id, to, todayKL()]);
  revalidatePath("/own"); revalidatePath("/");
}
