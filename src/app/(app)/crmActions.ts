"use server";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { parseTags } from "@/lib/crm";

const int = (v: FormDataEntryValue | null) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);
const date = (v: FormDataEntryValue | null) => { const s = String(v ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

const refresh = (clientId?: number | null) => {
  revalidatePath("/"); revalidatePath("/tasks"); revalidatePath("/clients");
  if (clientId) revalidatePath(`/clients/${clientId}`);
};

export async function saveClientProfileAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("clientId")); if (!id) return;
  const src = text(fd.get("leadSource"), 60);
  await query("update clients set lead_source = $2, tags = $3 where id = $1", [id, src, parseTags(String(fd.get("tags") ?? ""))]);
  refresh(id);
}

export async function addNoteAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("clientId")); const body = text(fd.get("body"), 2000);
  if (!id || !body) return;
  await query("insert into client_notes (client_id, body) values ($1,$2)", [id, body]);
  refresh(id);
}

export async function deleteNoteAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("id")); const clientId = int(fd.get("clientId"));
  if (id) await query("delete from client_notes where id = $1", [id]);
  refresh(clientId);
}

export async function addSpecialDateAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("clientId")); const label = text(fd.get("label"), 80); const d = date(fd.get("date"));
  if (!id || !label || !d) return;
  const [y, m, day] = d.split("-").map(Number);
  await query("insert into special_dates (client_id, label, month, day, year) values ($1,$2,$3,$4,$5)", [id, label, m, day, fd.get("keepYear") === "on" ? y : null]);
  refresh(id);
}

export async function deleteSpecialDateAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("id")); const clientId = int(fd.get("clientId"));
  if (id) await query("delete from special_dates where id = $1", [id]);
  refresh(clientId);
}

export async function addTaskAction(fd: FormData) {
  await requireSession();
  const title = text(fd.get("title"), 200); if (!title) return;
  const clientId = int(fd.get("clientId")); const bookingId = int(fd.get("bookingId"));
  await query("insert into tasks (title, due_date, client_id, booking_id) values ($1,$2,$3,$4)", [title, date(fd.get("due")), clientId, bookingId]);
  refresh(clientId);
}

export async function completeTaskAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("id")); const clientId = int(fd.get("clientId"));
  if (id) await query("update tasks set done_at = case when done_at is null then now() else null end where id = $1", [id]);
  refresh(clientId);
}

export async function deleteTaskAction(fd: FormData) {
  await requireSession();
  const id = int(fd.get("id")); const clientId = int(fd.get("clientId"));
  if (id) await query("delete from tasks where id = $1", [id]);
  refresh(clientId);
}
