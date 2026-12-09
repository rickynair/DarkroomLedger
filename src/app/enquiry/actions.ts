"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { query, queryOne } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { lockedMinutes, recordFailure } from "@/lib/throttle";
import { sendEnquiryAlert } from "@/lib/notify";
import { appOrigin } from "@/lib/google/config";

export type EnquiryState = { ok?: true; error?: string; fieldErrors?: Record<string, string> } | null;

const schema = z.object({
  name: z.string().trim().min(1, "Please tell us your name").max(120),
  phone: z.string().trim().max(40).default(""),
  email: z.union([z.literal(""), z.string().trim().max(160).pipe(z.email("That email doesn't look right"))]).default(""),
  type: z.string().trim().max(80).default(""),
  date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")]).default(""),
  message: z.string().trim().max(2000).default(""),
});

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Public enquiry form: creates (or reuses) a client, an "enquiry" booking and a to-do to reply. Throttled per IP, with a honeypot. */
export async function submitEnquiry(_prev: EnquiryState, fd: FormData): Promise<EnquiryState> {
  if (String(fd.get("website") ?? "") !== "") return { ok: true }; // a bot filled the hidden field: pretend it worked, store nothing
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
  const keys = [`enquiry:${ip}`];
  const locked = await lockedMinutes(keys);
  if (locked) return { error: `Too many enquiries from this connection. Please try again in ${locked} minute${locked === 1 ? "" : "s"}.` };

  const r = schema.safeParse(Object.fromEntries(["name", "phone", "email", "type", "date", "message"].map((k) => [k, String(fd.get(k) ?? "")])));
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }
  const d = r.data;
  if (!d.phone && !d.email) return { error: "Please leave a phone number or an email so we can reply.", fieldErrors: { phone: "Phone or email needed" } };
  await recordFailure(keys); // counts this submission towards the limit (5 per 15 minutes)

  const digits = d.phone.replace(/\D/g, "");
  const existing = await queryOne<{ id: number }>(
    `select id from clients where kind = 'own' and ((nullif($1,'') is not null and lower(email) = lower($1))
       or (length($2) >= 8 and lower(name) = lower($3) and right(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), 8) = right($2, 8))) order by id limit 1`,
    [d.email, digits, d.name]);
  const clientId = existing?.id ?? (await queryOne<{ id: number }>(
    "insert into clients (kind, name, email, phone, lead_source) values ('own',$1,nullif($2,''),nullif($3,''),'Enquiry form') returning id",
    [d.name, d.email, d.phone]))!.id;

  const cat = d.type ? await queryOne<{ id: number }>("select id from categories where active and lower(name) = lower($1) limit 1", [d.type]) : null;
  const today = todayKL();
  const notes = [d.message, d.phone && `Phone: ${d.phone}`, d.email && `Email: ${d.email}`].filter(Boolean).join("\n\n");
  const b = await queryOne<{ id: number }>(
    "insert into bookings (client_id, category_id, title, status, notes, follow_up_date) values ($1,$2,$3,'enquiry',$4,$5) returning id",
    [clientId, cat?.id ?? null, `${d.name} - ${d.type || "Enquiry"}`.slice(0, 200), notes, addDays(today, 2)]);
  if (d.date) await query("insert into booking_events (booking_id, position, label, event_date) values ($1,0,'Event',$2)", [b!.id, d.date]);
  await query("insert into tasks (title, due_date, client_id, booking_id) values ($1,$2,$3,$4)", [`Reply to ${d.name}`, today, clientId, b!.id]);
  revalidatePath("/"); revalidatePath("/bookings"); revalidatePath("/clients"); revalidatePath("/tasks");
  if (process.env.RESEND_API_KEY) {
    const to = (await queryOne<{ email: string }>("select email from business_profile where id = 1").catch(() => null))?.email ?? null;
    await sendEnquiryAlert({ name: d.name, phone: d.phone, email: d.email, type: d.type, date: d.date, message: d.message, bookingId: b!.id }, await appOrigin(), to);
  }
  return { ok: true };
}
