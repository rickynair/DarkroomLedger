"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession, revokeAllSessions, createSession, destroySession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import sharp from "sharp";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { THEME_COOKIE, isTheme } from "@/lib/themes";
import { formatNumber } from "@/lib/documents";

export type SettingsState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string> } | null;

const MAX_LOGO = 500 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

const t = (max: number) => z.string().trim().max(max).default("");
const schema = z.object({
  name: t(160),
  registration_no: t(40),
  address: t(600),
  phone: t(40),
  email: z.union([z.literal(""), z.string().trim().max(160).pipe(z.email("Enter a valid email"))]).default(""),
  bank_name: t(120),
  bank_account_name: t(160),
  bank_account_no: t(60),
  payment_notes: t(1000),
  duitnow_id: t(80),
  payment_reference_prefix: t(20),
});

/** Verify magic bytes so a renamed file can't masquerade as an image. */
function sniff(buf: Buffer): string | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

export async function saveSettings(_: SettingsState, fd: FormData): Promise<SettingsState> {
  await requireSession();
  const keys = ["name", "registration_no", "address", "phone", "email", "bank_name", "bank_account_name", "bank_account_no", "payment_notes", "duitnow_id", "payment_reference_prefix"];
  const r = schema.safeParse(Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "")])));
  const fieldErrors: Record<string, string> = {};
  if (!r.success) for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;

  // Logo: undefined = keep, null = remove, string = new data URL
  let logo: string | null | undefined;
  const file = fd.get("logo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_LOGO) fieldErrors.logo = "Logo must be 500KB or smaller.";
    else if (!TYPES.includes(file.type)) fieldErrors.logo = "Logo must be a PNG, JPEG or WebP image.";
    else {
      const buf = Buffer.from(await file.arrayBuffer());
      const real = sniff(buf);
      if (!real || !TYPES.includes(real)) fieldErrors.logo = "That file doesn't look like a valid PNG, JPEG or WebP image.";
      else {
        // Normalise to PNG (keeps transparency; the PDF renderer only draws PNG/JPEG)
        try {
          const norm = (trim: boolean) => {
            let img = sharp(buf).rotate();
            if (trim) img = img.trim();
            return img.resize({ width: 800, withoutEnlargement: true }).png().toBuffer();
          };
          // Trimming can fail on uniform/tiny images; fall back to the untrimmed logo.
          const png = await norm(true).catch(() => norm(false));
          logo = `data:image/png;base64,${png.toString("base64")}`;
        } catch {
          fieldErrors.logo = "That image could not be processed. Try another file.";
        }
      }
    }
  } else if (fd.get("remove_logo") === "1") logo = null;

  // DuitNow QR: same rules as the logo; stored as a plain PNG (no trim: the QR needs its quiet zone)
  let qr: string | null | undefined;
  const qrFile = fd.get("duitnow_qr");
  if (qrFile instanceof File && qrFile.size > 0) {
    if (qrFile.size > MAX_LOGO) fieldErrors.duitnow_qr = "QR image must be 500KB or smaller.";
    else if (!TYPES.includes(qrFile.type)) fieldErrors.duitnow_qr = "QR image must be a PNG, JPEG or WebP image.";
    else {
      const buf = Buffer.from(await qrFile.arrayBuffer());
      const real = sniff(buf);
      if (!real || !TYPES.includes(real)) fieldErrors.duitnow_qr = "That file doesn't look like a valid PNG, JPEG or WebP image.";
      else {
        try {
          const png = await sharp(buf).rotate().resize({ width: 800, withoutEnlargement: true }).png().toBuffer();
          qr = `data:image/png;base64,${png.toString("base64")}`;
        } catch {
          fieldErrors.duitnow_qr = "That image could not be processed. Try another file.";
        }
      }
    }
  } else if (fd.get("remove_duitnow_qr") === "1") qr = null;

  if (!r.success || Object.keys(fieldErrors).length)
    return { error: "Please fix the highlighted fields.", fieldErrors };

  const d = r.data;
  await query(
    `insert into business_profile (id, name, registration_no, address, phone, email, bank_name, bank_account_name, bank_account_no, payment_notes, duitnow_id, payment_reference_prefix)
     values (1,$1,$9,$2,$3,$4,$5,$6,$7,$8,$10,$11)
     on conflict (id) do update set name=$1, registration_no=$9, address=$2, phone=$3, email=$4, bank_name=$5,
       bank_account_name=$6, bank_account_no=$7, payment_notes=$8, duitnow_id=$10, payment_reference_prefix=$11`,
    [d.name, d.address, d.phone, d.email, d.bank_name, d.bank_account_name, d.bank_account_no, d.payment_notes, d.registration_no, d.duitnow_id, d.payment_reference_prefix],
  );
  if (logo !== undefined) await query("update business_profile set logo_data = $1 where id = 1", [logo]);
  if (qr !== undefined) await query("update business_profile set duitnow_qr_data = $1 where id = 1", [qr]);
  revalidatePath("/", "layout"); // the sidebar shows the business name
  return { ok: true };
}

/** Theme lives on the account (so it follows you across devices); the cookie only styles the login page. */
export async function setTheme(theme: string): Promise<{ ok: boolean }> {
  const s = await requireSession();
  if (!isTheme(theme)) return { ok: false };
  await query("update users set theme = $1 where id = $2", [theme, s.userId]);
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true };
}

export type PasswordState = { ok?: boolean; error?: string } | null;

export async function changePassword(_: PasswordState, fd: FormData): Promise<PasswordState> {
  const s = await requireSession();
  const cur = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const again = String(fd.get("again") ?? "");
  if (next.length < 8) return { error: "New password must be at least 8 characters." };
  if (next.length > 200) return { error: "New password is too long." };
  if (next !== again) return { error: "The two new passwords don't match." };
  const u = await queryOne<{ password_hash: string }>("select password_hash from users where id = $1", [s.userId]);
  if (!u || !(await bcrypt.compare(cur, u.password_hash))) return { error: "Current password is incorrect." };
  // Bumping token_version signs out every other device; re-issue this device's cookie so it stays signed in.
  await query("update users set password_hash = $1 where id = $2", [await bcrypt.hash(next, 10), s.userId]);
  await revokeAllSessions(s.userId);
  await createSession(s.userId, s.email);
  return { ok: true };
}

/** "Log out of all devices": revoke every session including this one. */
export async function logoutAllAction() {
  const s = await requireSession();
  await revokeAllSessions(s.userId);
  await destroySession();
  redirect("/login");
}

export type NumberingState = { ok?: boolean; error?: string } | null;

/** Set the number the NEXT invoice / quote will get (e.g. continue from a Canva series). */
export async function setNumbering(_: NumberingState, fd: FormData): Promise<NumberingState> {
  await requireSession();
  const kinds = [
    { key: "invoice", field: "next_invoice", prefix: "INV" as const, label: "invoice" },
    { key: "quote", field: "next_quote", prefix: "QUO" as const, label: "quote" },
  ];
  const updates: { key: string; value: number }[] = [];
  for (const k of kinds) {
    const raw = String(fd.get(k.field) ?? "").trim();
    if (!/^\d{1,6}$/.test(raw) || Number(raw) < 1) return { error: `Enter the next ${k.label} number as a whole number (1 or more).` };
    const next = Number(raw);
    const used = await query<{ number: string }>("select number from documents where doc_type = $1", [k.key]);
    const highest = used.reduce((m, r) => Math.max(m, Number(/^[A-Z]+-(\d+)$/.exec(r.number)?.[1] ?? 0)), 0);
    if (next <= highest) return { error: `Next ${k.label} number must be higher than the last one used (${formatNumber(k.prefix, highest)}).` };
    updates.push({ key: k.key, value: next - 1 });
  }
  for (const u of updates)
    await query("insert into counters (key, value) values ($1, $2) on conflict (key) do update set value = $2", [u.key, u.value]);
  revalidatePath("/settings");
  return { ok: true };
}
