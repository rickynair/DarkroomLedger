"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";

export type ClientState = { error?: string; fieldErrors?: Record<string, string> } | null;

const opt = (max: number) => z.string().trim().max(max).optional().default("");
const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  name2: opt(120),
  company: opt(160),
  email: z.union([z.literal(""), z.string().trim().max(160).pipe(z.email("Enter a valid email"))]).default(""),
  phone: opt(40),
  address: opt(500),
});

function parse(fd: FormData) {
  const raw = Object.fromEntries(
    ["name", "name2", "company", "email", "phone", "address"].map((k) => [k, String(fd.get(k) ?? "")]),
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
  await query(
    "insert into clients (name, name2, company, email, phone, address) values ($1,$2,$3,$4,$5,$6)",
    [d.name, n(d.name2), n(d.company), n(d.email), n(d.phone), n(d.address)],
  );
  revalidatePath("/clients");
  redirect("/clients");
}

export async function updateClient(id: number, _: ClientState, fd: FormData): Promise<ClientState> {
  await requireSession();
  const p = parse(fd);
  if (!p.data) return p.state!;
  const d = p.data;
  await query(
    "update clients set name=$2, name2=$3, company=$4, email=$5, phone=$6, address=$7 where id=$1",
    [id, d.name, n(d.name2), n(d.company), n(d.email), n(d.phone), n(d.address)],
  );
  revalidatePath("/clients");
  redirect("/clients");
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
