"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { DocError, deletePayment, listDocuments, recordPayment } from "@/lib/documents";
import { GIG_HAS_LIVE_INVOICE, saveContactPhone } from "@/lib/gigs";
import { createInvoiceForGig, ensureFreelanceClient } from "@/lib/gigInvoice";
import { isOver } from "@/lib/freelance";

/* The one-tap buttons. Each update touches only its own column(s) and returns what was there before, for Undo. */

const NOTE = "Marked paid from Freelance";
const GONE = "This job no longer exists.";
const goodId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) < 2_147_483_647;
const goodDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d) && d >= "2000-01-01";

function refresh() {
  for (const p of ["/freelance", "/earnings", "/invoices"]) revalidatePath(p, "layout");
  revalidatePath("/"); revalidatePath("/money");
}

/** `doneAt` is only passed by Undo, to put back exactly what was there. */
export async function setDone(id: number, done: boolean, doneAt?: string | null): Promise<{ error?: string; prev?: { done: boolean; doneAt: string | null } }> {
  await requireSession();
  if (!goodId(id) || typeof done !== "boolean" || (doneAt != null && !goodDate(doneAt))) return { error: GONE };
  const at = doneAt !== undefined ? doneAt : done ? todayKL() : null;
  const r = await queryOne<{ done: boolean; done_at: string | null }>(
    `update freelance_gigs g set done = $2, done_at = $3, updated_at = now()
     from (select id, done, done_at from freelance_gigs where id = $1 for update) o where g.id = o.id returning o.done, o.done_at`, [id, done, at]);
  if (!r) return { error: GONE };
  refresh();
  return { prev: { done: r.done, doneAt: r.done_at } };
}

export async function setPhotos(id: number, on: boolean): Promise<{ error?: string; prev?: boolean }> {
  await requireSession();
  if (!goodId(id) || typeof on !== "boolean") return { error: GONE };
  const r = await queryOne<{ photos_handover: string }>(
    `update freelance_gigs g set photos_handover = $2, updated_at = now()
     from (select id, photos_handover from freelance_gigs where id = $1 for update) o where g.id = o.id returning o.photos_handover`,
    [id, on ? "Complete" : "Incomplete"]);
  if (!r) return { error: GONE };
  refresh();
  return { prev: r.photos_handover === "Complete" };
}

type PaidResult = { error?: string; prev?: { paid: boolean; paidDate: string | null }; payment?: { docId: number; paymentId: number; number: string } };

/** Without a sent invoice this is the job's own paid flag. With one, the money is
 *  recorded as a payment on the invoice, and the job follows it; it can't be un-ticked from here.
 *  `date` = the paid date to keep (changing the date, or Undo). */
export async function setPaid(id: number, paid: boolean, date?: string | null): Promise<PaidResult> {
  await requireSession();
  if (!goodId(id) || typeof paid !== "boolean" || (date != null && !goodDate(date))) return { error: "Enter a valid date." };
  const live = await query<{ id: number }>("select id from documents where gig_id = $1 and doc_type = 'invoice' and status not in ('void','draft')", [id]);
  if (live.length) {
    if (!paid || date !== undefined) return { error: "This job is paid through its invoice. Make the change there." };
    const open = (await listDocuments({ ids: live.map((d) => d.id) })).filter((d) => d.balance > 0.005);
    if (!open.length) return { error: "The invoice is already paid." };
    if (open.length > 1) return { error: "This job has two unpaid invoices. Record the payment on the invoice." };
    const doc = open[0];
    try {
      await recordPayment(doc.id, { paidDate: todayKL(), amount: String(doc.balance), method: "", note: NOTE, stageId: null });
    } catch (e) {
      if (e instanceof DocError) return { error: e.message };
      throw e;
    }
    const p = await queryOne<{ id: number }>("select id from payments where document_id = $1 and note = $2 and deleted_at is null order by id desc limit 1", [doc.id, NOTE]);
    refresh();
    return { payment: p ? { docId: doc.id, paymentId: p.id, number: doc.number } : undefined };
  }
  const r = await queryOne<{ paid: boolean; paid_date: string | null }>(
    `update freelance_gigs g set paid = $2,
       paid_date = case when $3::boolean then $4::date when $2::boolean then coalesce(g.paid_date, $5::date) else null end, updated_at = now()
     from (select id, paid, paid_date from freelance_gigs where id = $1 for update) o
     where g.id = o.id and not ${GIG_HAS_LIVE_INVOICE} returning o.paid, o.paid_date`,
    [id, paid, date !== undefined, date ?? null, todayKL()]);
  if (!r) return { error: GONE };
  refresh();
  return { prev: { paid: r.paid, paidDate: r.paid_date } };
}

/** Undo of Paid on an invoiced job: removes exactly the payment that tap recorded, nothing else. */
export async function undoInvoicePayment(gigId: number, docId: number, paymentId: number): Promise<{ error?: string }> {
  await requireSession();
  if (!goodId(gigId) || !goodId(docId) || !goodId(paymentId)) return { error: "Payment not found." };
  const mine = await queryOne(
    "select p.id from payments p join documents d on d.id = p.document_id where p.id = $1 and d.id = $2 and d.gig_id = $3 and p.note = $4",
    [paymentId, docId, gigId, NOTE]);
  if (!mine) return { error: "Payment not found." };
  try { await deletePayment(docId, paymentId, "Undone from the Freelance list"); } catch (e) {
    if (e instanceof DocError) return { error: e.message };
    throw e;
  }
  refresh();
  return {};
}

/** A draft invoice for the job, matching or creating the client from "who hired me" first if it has none. */
async function invoiceFor(id: number): Promise<number> {
  const g = await queryOne<{ client_id: number | null; owner_name: string }>("select client_id, owner_name from freelance_gigs where id = $1", [id]);
  if (!g) throw new DocError(GONE);
  if (!g.client_id) {
    if (!g.owner_name.trim()) throw new DocError("Add who hired you first, then create the invoice.");
    const client = await ensureFreelanceClient(g.owner_name);
    await query("update freelance_gigs set client_id = $2, updated_at = now() where id = $1 and client_id is null", [id, client]);
  }
  await saveContactPhone(id); // so the invoice page never asks for a number the job already holds
  return createInvoiceForGig(id);
}

/** A WhatsApp message was opened for this job: keep the contact's mobile on its client if the client has none. */
export async function saveGigPhoneAction(id: number): Promise<void> {
  await requireSession();
  if (!goodId(id)) return;
  await saveContactPhone(id);
  revalidatePath("/clients", "layout");
}

export async function createInvoiceAction(id: number): Promise<{ error?: string }> {
  await requireSession();
  if (!goodId(id)) return { error: GONE };
  try { await invoiceFor(id); } catch (e) {
    if (e instanceof DocError) return { error: e.message };
    throw e;
  }
  refresh();
  return {};
}

/** "Invoice all": one draft per job. Each job is checked again, and a failure never stops the others. */
export async function createInvoicesAction(ids: number[]): Promise<{ created: number; failed: string[] }> {
  await requireSession();
  let created = 0;
  const failed: string[] = [];
  for (const id of [...new Set(Array.isArray(ids) ? ids : [])].filter(goodId).slice(0, 100)) {
    const g = await queryOne<{ name: string; paid: boolean; done: boolean; shoot_date: string | null }>(
      "select name, paid, done, shoot_date from freelance_gigs where id = $1", [id]);
    if (!g) { failed.push(GONE); continue; }
    if (g.paid || !isOver({ done: g.done, shootDate: g.shoot_date }, todayKL())) { failed.push(`${g.name}: already paid or not shot yet.`); continue; }
    try { await invoiceFor(id); created++; } catch (e) {
      failed.push(`${g.name}: ${e instanceof DocError ? e.message : "could not be created. Try it from the job."}`);
    }
  }
  refresh();
  return { created, failed };
}
