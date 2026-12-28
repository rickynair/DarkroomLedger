"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { safeNext } from "@/lib/clients";

export type ClientState = { error?: string; fieldErrors?: Record<string, string> } | null;

const opt = (max: number) => z.string().trim().max(max).optional().default("");
const schema = z.object({
  kind: z.enum(["own", "freelance"]).default("own"),
  name: z.string().trim().min(1, "Name is required").max(120),
  name2: opt(120),
  company: opt(160),
  contact_person: opt(120),
  email: z.union([z.literal(""), z.string().trim().max(160).pipe(z.email("Enter a valid email"))]).default(""),
  phone: opt(40),
  address: opt(500),
  notes: opt(2000),
});

function parse(fd: FormData) {
  const raw = Object.fromEntries(
    ["kind", "name", "name2", "company", "contact_person", "email", "phone", "address", "notes"].map((k) => [k, String(fd.get(k) ?? (k === "kind" ? "own" : ""))]),
  );
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data };
  const fieldErrors: Record<string, string> = {};
  for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
  return { state: { error: "Please fix the highlighted fields.", fieldErrors } as ClientState };
}

const n = (s: string) => (s === "" ? null : s);

export async function createClient(_: ClientState, fd: FormData): Promise<ClientState> {
  await requireSession();
  const p = parse(fd);
  if (!p.data) return p.state!;
  const d = p.data;
  const freelance = d.kind === "freelance";
  const row = await queryOne<{ id: number }>(
    `insert into clients (kind, name, name2, company, contact_person, email, phone, address, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [d.kind, d.name, freelance ? null : n(d.name2), freelance ? null : n(d.company), freelance ? n(d.contact_person) : null,
      n(d.email), n(d.phone), freelance ? null : n(d.address), freelance ? n(d.notes) : null],
  );
  revalidatePath("/clients");
  revalidatePath("/");
  // Coming from the job form, go back to it with the new client chosen. Otherwise a freelance client lands on its page, where "Add a freelance job" is the next step.
  const next = freelance ? safeNext(String(fd.get("next") ?? "")) : null;
  if (next) redirect(`${next}${next.includes("?") ? "&" : "?"}client=${row!.id}`);
  redirect(freelance ? `/clients/${row!.id}` : "/clients");
}

export async function updateClient(id: number, _: ClientState, fd: FormData): Promise<ClientState> {
  await requireSession();
  const p = parse(fd);
  if (!p.data) return p.state!;
  const d = p.data;
  // The kind is changed only through switchClientKind; saving the form keeps whatever the client is.
  const cur = await queryOne<{ kind: string }>("select kind from clients where id = $1", [id]);
  if (!cur) return { error: "This client no longer exists." };
  if (cur.kind === "freelance") {
    await query(
      "update clients set name=$2, contact_person=$3, email=$4, phone=$5, notes=$6 where id=$1",
      [id, d.name, n(d.contact_person), n(d.email), n(d.phone), n(d.notes)],
    );
  } else {
    await query(
      "update clients set name=$2, name2=$3, company=$4, email=$5, phone=$6, address=$7 where id=$1",
      [id, d.name, n(d.name2), n(d.company), n(d.email), n(d.phone), n(d.address)],
    );
  }
  revalidatePath("/clients");
  revalidatePath("/freelance");
  redirect(cur.kind === "freelance" ? "/clients?kind=freelance" : "/clients");
}

/** Switch a client between own and freelance, only while it has nothing that belongs to the other kind. */
export async function switchClientKind(id: number, kind: "own" | "freelance"): Promise<ClientState> {
  await requireSession();
  if (kind !== "own" && kind !== "freelance") return { error: "Unknown client type." };
  const cur = await queryOne<{ kind: string }>("select kind from clients where id = $1", [id]);
  if (!cur) return { error: "This client no longer exists." };
  if (cur.kind !== kind) {
    const r = await queryOne<{ docs: string; books: string; gigs: string }>(
      `select (select count(*) from documents where client_id = $1)::text docs,
              (select count(*) from bookings where client_id = $1)::text books,
              (select count(*) from freelance_gigs where client_id = $1)::text gigs`, [id]);
    if (kind === "freelance" && (Number(r?.docs) > 0 || Number(r?.books) > 0))
      return { error: "This client has invoices, quotes or bookings, so it can't become a freelance client." };
    if (kind === "own" && Number(r?.gigs) > 0)
      return { error: "This client has freelance jobs, so it can't become an own-project client." };
    await query("update clients set kind = $2 where id = $1", [id, kind]);
  }
  revalidatePath("/clients");
  revalidatePath("/");
  redirect(`/clients/${id}`);
}

export async function deleteClient(id: number): Promise<ClientState> {
  await requireSession();
  const r = await queryOne<{ c: string }>("select count(*)::text c from documents where client_id = $1", [id]);
  const count = Number(r?.c ?? 0);
  if (count > 0) {
    return {
      error: `This client has ${count} invoice/quote document${count === 1 ? "" : "s"} and can't be deleted. Remove or reassign those documents first.`,
    };
  }
  await query("delete from clients where id = $1", [id]);
  revalidatePath("/clients");
  redirect("/clients");
}
