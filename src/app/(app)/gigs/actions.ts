"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { DocError } from "@/lib/documents";
import { ampmOf } from "@/lib/google/events";
import { forgetLinks, linkImported, removeCalendarEntries, syncGig } from "@/lib/google/sync";
import { GIG_HAS_LIVE_INVOICE } from "@/lib/gigs";
import { addExpensesToGigInvoice, createInvoiceForGig, ensureFreelanceClient, liveInvoiceNumberForGig } from "@/lib/gigInvoice";
import { defaultJobName } from "@/lib/freelance";

export type GigFormState = { error?: string; fieldErrors?: Record<string, string> };

const optDate = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")]).transform((v) => v || null);
const optTime = z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time")]).transform((v) => v || null);
const ampm = z.enum(["", "AM", "PM"], { error: "Choose AM, PM or leave blank" });

const GigSchema = z.object({
  name: z.string().trim().min(1, "Job name is required").max(200, "Job name is too long"),
  owner_name: z.string().trim().max(200).default(""),
  owner_contact: z.string().trim().max(200).default(""),
  client_id: z.union([z.literal(""), z.coerce.number().int().positive()]).default(""),
  shoot_date: optDate,
  shoot_time: ampm,
  start_time: optTime.optional().transform((v) => v ?? null),
  end_time: optTime.optional().transform((v) => v ?? null),
  location: z.string().trim().max(300).default(""),
  shooter_role: z.enum(["Main", "2nd Shooter"], { error: "Choose Main or 2nd Shooter" }),
  payment_amount: z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "Payment must be an amount like 800 or 800.50"),
  paid: z.boolean(),
  paid_date: optDate.optional(),
  photos_handover: z.enum(["Incomplete", "Complete"], { error: "Choose Complete or Incomplete" }),
  next_action: z.string().trim().max(500).default(""),
  due_date: optDate,
  due_time: ampm,
  notes: z.string().trim().max(4000).default(""),
});

/** Validate, insert or update, and sync to Google Calendar. Shared by the full form and the short new-job form.
 *  `resolveClient` runs only once everything has passed validation, so a rejected form never creates a client. */
async function persistGig(formData: FormData, resolveClient?: () => Promise<number>): Promise<GigFormState | { savedId: number; cal: string; date: string | null }> {
  const raw = Object.fromEntries(formData.entries());
  const parsed = GigSchema.safeParse({ ...raw, paid: formData.get("paid") === "on" });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: Object.values(fieldErrors)[0], fieldErrors };
  }
  const d = parsed.data;
  if (d.end_time && !d.start_time) return { error: "Enter a start time too, or clear the end time.", fieldErrors: { end_time: "Enter a start time too" } };
  if (d.start_time && d.end_time && d.end_time <= d.start_time) return { error: "End time must be after the start time.", fieldErrors: { end_time: "End time must be after the start time" } };
  if (d.start_time) d.shoot_time = ampmOf(d.start_time); // exact times win over the AM/PM choice
  // A job may point at a freelance client; an unknown or non-freelance id is ignored. The owner fields stay filled so
  // PDFs, exports and older code keep working.
  let clientId: number | null = null;
  if (d.client_id === "" && resolveClient) d.client_id = await resolveClient();
  if (d.client_id !== "") {
    const c = await queryOne<{ name: string; contact_person: string | null; phone: string | null }>(
      "select name, contact_person, phone from clients where id = $1 and kind = 'freelance'", [d.client_id]);
    if (c) {
      clientId = d.client_id;
      if (!d.owner_name) d.owner_name = c.name;
      if (!d.owner_contact) d.owner_contact = [c.contact_person, c.phone].filter(Boolean).join(" · ");
    }
  }
  const idRaw = formData.get("id");
  const id = idRaw ? Number(idRaw) : null;
  let savedId = id ?? 0;
  // While a job has an invoice, the invoice's payments are the income: paid is controlled from the invoice only.
  let paidDate = d.paid ? d.paid_date ?? todayKL() : null;
  if (id) {
    const invNo = await liveInvoiceNumberForGig(id);
    const cur = invNo ? await queryOne<{ paid: boolean; paid_date: string | null }>("select paid, paid_date from freelance_gigs where id = $1", [id]) : null;
    if (invNo && cur) {
      if (d.paid !== cur.paid)
        return { error: `This job has invoice ${invNo}. Record the payment on the invoice and the job will update by itself.`, fieldErrors: { paid: "Paid is set from the invoice" } };
      d.paid = cur.paid; paidDate = cur.paid_date;
    }
  }
  const vals = [d.name, d.owner_name, d.owner_contact, d.shoot_date, d.shoot_time, d.location, d.shooter_role,
    d.payment_amount, d.paid, paidDate, d.photos_handover, d.next_action, d.due_date, d.due_time, d.notes, clientId, d.start_time, d.end_time];
  if (id) {
    const r = await query(
      `update freelance_gigs set name=$1, owner_name=$2, owner_contact=$3, shoot_date=$4, shoot_time=$5, location=$6,
         shooter_role=$7, payment_amount=$8, paid=$9, paid_date=$10, photos_handover=$11, next_action=$12,
         due_date=$13, due_time=$14, notes=$15, client_id=$16, start_time=$17, end_time=$18, updated_at=now() where id=$19 returning id`,
      [...vals, id],
    );
    if (!r.length) return { error: "This job no longer exists." };
  } else {
    const [row] = await query<{ id: number }>(
      `insert into freelance_gigs (name, owner_name, owner_contact, shoot_date, shoot_time, location, shooter_role,
         payment_amount, paid, paid_date, photos_handover, next_action, due_date, due_time, notes, client_id, start_time, end_time)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
      vals,
    );
    savedId = row.id;
  }
  // Google Calendar (best effort, never blocks the save). A job added from a calendar entry is linked to it instead of creating a second entry.
  let cal = "";
  const calId = String(formData.get("cal_id") ?? ""), calEv = String(formData.get("cal_ev") ?? "");
  if (!id && calId && calEv) cal = (await linkImported("gig", savedId, calId, calEv)) ? "linked" : "";
  else {
    const r = await syncGig(savedId);
    cal = r.skipped ? "" : r.ok ? (r.created ? "created" : "updated") : "failed";
  }
  revalidatePath("/freelance", "layout");
  revalidatePath("/calendar");
  revalidatePath("/");
  revalidatePath("/earnings");
  revalidatePath("/money");
  revalidatePath("/clients");
  return { savedId, cal, date: d.shoot_date };
}

export async function saveGig(_prev: GigFormState, formData: FormData): Promise<GigFormState> {
  await requireSession();
  const r = await persistGig(formData);
  if (!("savedId" in r)) return r;
  redirect(`/freelance?saved=1${r.cal ? `&cal=${r.cal}&gig=${r.savedId}` : ""}`);
}

/** The new-job sheet: date, location, who hired me, payment. Always adds a job (never edits one). */
export async function quickSaveGig(_prev: GigFormState, formData: FormData): Promise<GigFormState> {
  await requireSession();
  const s = (k: string) => String(formData.get(k) ?? "").trim();
  const who = s("owner_name");
  const missing: Record<string, string> = {};
  if (!s("shoot_date")) missing.shoot_date = "Pick the shoot date";
  if (!who) missing.owner_name = "Enter who hired you";
  if (Object.keys(missing).length) return { error: Object.values(missing)[0], fieldErrors: missing };
  const data = new FormData();
  for (const k of ["name", "owner_name", "owner_contact", "shoot_date", "shoot_time", "start_time", "end_time", "location", "shooter_role", "payment_amount", "notes", "client_id", "cal_id", "cal_ev"]) data.set(k, s(k));
  if (!s("name")) data.set("name", defaultJobName(who, s("location")));
  if (!s("shooter_role")) data.set("shooter_role", "Main");
  data.set("photos_handover", "Incomplete");
  data.set("due_date", ""); data.set("due_time", "");
  const r = await persistGig(data, () => ensureFreelanceClient(who));
  if (!("savedId" in r)) return r;
  const tab = r.date && r.date < todayKL() ? "&tab=waiting" : "";
  redirect(`/freelance?saved=1${r.cal ? `&cal=${r.cal}` : ""}&gig=${r.savedId}${tab}`);
}

export async function deleteGig(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  let cal = "";
  if (Number.isInteger(id)) {
    // Deleting the Google entry too is the owner's choice (a checkbox), never automatic.
    if (formData.get("delete_calendar") === "on") { const r = await removeCalendarEntries("gig", id); if (!r.ok) cal = "&cal=deletefailed"; }
    await forgetLinks("gig", id);
    await query("delete from freelance_gigs where id=$1", [id]);
  }
  revalidatePath("/freelance");
  revalidatePath("/calendar");
  revalidatePath("/");
  redirect(`/freelance?deleted=1${cal}`);
}

export async function createGigInvoiceAction(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  let invId: number;
  try { invId = await createInvoiceForGig(id); } catch (e) {
    if (e instanceof DocError) redirect(`/gigs/${id}/edit?invoiceError=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/freelance");
  revalidatePath("/invoices");
  redirect(`/invoices/${invId}`);
}

export async function addExpensesToInvoiceAction(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  let r: { id: number; addOn: boolean };
  try { r = await addExpensesToGigInvoice(id); } catch (e) {
    if (e instanceof DocError) redirect(`/gigs/${id}/edit?invoiceError=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/freelance"); revalidatePath("/invoices"); revalidatePath("/earnings", "layout");
  redirect(`/invoices/${r.id}`);
}

/** One tap from the list: the client has paid this job, as of today. Jobs with a sent invoice are paid through the invoice instead. */
export async function markGigPaidAction(id: number): Promise<{ error?: string; ok?: string } | null> {
  await requireSession();
  const r = await query(`update freelance_gigs g set paid = true, paid_date = coalesce(paid_date, $2), updated_at = now() where id = $1 and not paid and not ${GIG_HAS_LIVE_INVOICE} returning id`, [id, todayKL()]);
  if (!r.length) return { error: "This job is already paid or is paid through its invoice." };
  revalidatePath("/freelance"); revalidatePath("/"); revalidatePath("/earnings");
  return { ok: "Marked as paid." };
}

/** Tidy-up screen: change a job's role and photo status without opening the whole form. */
export async function quickFixGigAction(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  const role = String(formData.get("shooter_role"));
  const ho = String(formData.get("photos_handover"));
  if (!Number.isInteger(id) || !["Main", "2nd Shooter"].includes(role) || !["Incomplete", "Complete"].includes(ho)) return;
  await query("update freelance_gigs set shooter_role = $2, photos_handover = $3, updated_at = now() where id = $1", [id, role, ho]);
  revalidatePath("/gigs/fix"); revalidatePath("/freelance"); revalidatePath("/");
}
