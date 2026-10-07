"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { DocError } from "@/lib/documents";
import { addExpensesToGigInvoice, createInvoiceForGig, liveInvoiceNumberForGig } from "@/lib/gigInvoice";

export type GigFormState = { error?: string; fieldErrors?: Record<string, string> };

const optDate = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")]).transform((v) => v || null);
const ampm = z.enum(["", "AM", "PM"], { error: "Choose AM, PM or leave blank" });

const GigSchema = z.object({
  name: z.string().trim().min(1, "Job name is required").max(200, "Job name is too long"),
  owner_name: z.string().trim().max(200).default(""),
  owner_contact: z.string().trim().max(200).default(""),
  client_id: z.union([z.literal(""), z.coerce.number().int().positive()]).default(""),
  shoot_date: optDate,
  shoot_time: ampm,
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

export async function saveGig(_prev: GigFormState, formData: FormData): Promise<GigFormState> {
  await requireSession();
  const raw = Object.fromEntries(formData.entries());
  const parsed = GigSchema.safeParse({ ...raw, paid: formData.get("paid") === "on" });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: Object.values(fieldErrors)[0], fieldErrors };
  }
  const d = parsed.data;
  // A job may point at a freelance client; an unknown or non-freelance id is ignored. The owner fields stay filled so
  // PDFs, exports and older code keep working.
  let clientId: number | null = null;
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
    d.payment_amount, d.paid, paidDate, d.photos_handover, d.next_action, d.due_date, d.due_time, d.notes, clientId];
  if (id) {
    const r = await query(
      `update freelance_gigs set name=$1, owner_name=$2, owner_contact=$3, shoot_date=$4, shoot_time=$5, location=$6,
         shooter_role=$7, payment_amount=$8, paid=$9, paid_date=$10, photos_handover=$11, next_action=$12,
         due_date=$13, due_time=$14, notes=$15, client_id=$16, updated_at=now() where id=$17 returning id`,
      [...vals, id],
    );
    if (!r.length) return { error: "This job no longer exists." };
  } else {
    await query(
      `insert into freelance_gigs (name, owner_name, owner_contact, shoot_date, shoot_time, location, shooter_role,
         payment_amount, paid, paid_date, photos_handover, next_action, due_date, due_time, notes, client_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      vals,
    );
  }
  revalidatePath("/bookings");
  revalidatePath("/");
  revalidatePath("/earnings");
  revalidatePath("/clients");
  redirect("/bookings?tab=freelance&saved=1");
}

export async function deleteGig(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  if (Number.isInteger(id)) await query("delete from freelance_gigs where id=$1", [id]);
  revalidatePath("/bookings");
  revalidatePath("/");
  redirect("/bookings?tab=freelance&deleted=1");
}

export async function createGigInvoiceAction(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  let invId: number;
  try { invId = await createInvoiceForGig(id); } catch (e) {
    if (e instanceof DocError) redirect(`/gigs/${id}/edit?invoiceError=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/bookings");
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
  revalidatePath("/bookings"); revalidatePath("/invoices"); revalidatePath("/earnings", "layout");
  redirect(`/invoices/${r.id}`);
}
