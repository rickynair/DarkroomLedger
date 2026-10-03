"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";

const priceStr = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,2})?$/, "Price must be a number like 1500 or 1500.50");

const ItemSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  category_id: z.coerce.number().int().positive(),
  kind: z.enum(["package", "unit", "addon"]),
  name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().trim().max(500).default(""),
  price: priceStr,
  unit_label: z.string().trim().max(60).default(""),
  inclusions: z.string().max(4000).default(""),
});

function fail(slug: string, msg: string): never {
  redirect(`/catalog?cat=${encodeURIComponent(slug)}&error=${encodeURIComponent(msg)}`);
}

async function slugOf(categoryId: number) {
  const c = await queryOne<{ slug: string }>("select slug from categories where id=$1", [categoryId]);
  return c?.slug ?? "";
}

export async function saveItem(formData: FormData) {
  await requireSession();
  const raw = Object.fromEntries(formData.entries());
  if (raw.id === "") delete raw.id;
  const parsed = ItemSchema.safeParse(raw);
  const slug = await slugOf(Number(raw.category_id));
  if (!parsed.success) fail(slug, parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  if (d.kind === "unit" && !d.unit_label) fail(slug, "Unit label is required (e.g. per hour)");
  const inclusions =
    d.kind === "package"
      ? d.inclusions.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 50)
      : [];
  const unit = d.kind === "unit" ? d.unit_label : null;

  if (d.id) {
    const r = await query(
      `update catalog_items set name=$1, description=$2, price=$3, unit_label=$4, inclusions=$5::jsonb
       where id=$6 and category_id=$7 and kind=$8 returning id`,
      [d.name, d.description, d.price, unit, JSON.stringify(inclusions), d.id, d.category_id, d.kind],
    );
    if (!r.length) fail(slug, "Item not found");
  } else {
    await query(
      `insert into catalog_items (category_id, kind, name, description, price, unit_label, inclusions, sort)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,
         coalesce((select max(sort)+1 from catalog_items where category_id=$1 and kind=$2),0))`,
      [d.category_id, d.kind, d.name, d.description, d.price, unit, JSON.stringify(inclusions)],
    );
  }
  revalidatePath("/catalog");
  redirect(`/catalog?cat=${encodeURIComponent(slug)}&saved=1`);
}

const IdSchema = z.object({ id: z.coerce.number().int().positive() });

export async function toggleItem(formData: FormData) {
  await requireSession();
  const { id } = IdSchema.parse(Object.fromEntries(formData.entries()));
  const r = await queryOne<{ slug: string }>(
    `update catalog_items i set active = not active from categories c
     where i.id=$1 and c.id=i.category_id returning c.slug`,
    [id],
  );
  revalidatePath("/catalog");
  redirect(`/catalog?cat=${encodeURIComponent(r?.slug ?? "")}`);
}

export async function deleteItem(formData: FormData) {
  await requireSession();
  const { id } = IdSchema.parse(Object.fromEntries(formData.entries()));
  const r = await queryOne<{ slug: string }>(
    `delete from catalog_items i using categories c
     where i.id=$1 and c.id=i.category_id returning c.slug`,
    [id],
  );
  revalidatePath("/catalog");
  redirect(`/catalog?cat=${encodeURIComponent(r?.slug ?? "")}&deleted=1`);
}

const TermsSchema = z.object({
  category_id: z.coerce.number().int().positive(),
  body: z.string().max(10000, "Terms are too long (max 10,000 characters)"),
});

export async function saveTerms(formData: FormData) {
  await requireSession();
  const parsed = TermsSchema.safeParse(Object.fromEntries(formData.entries()));
  const rawId = Number(formData.get("category_id"));
  const rawSlug = Number.isInteger(rawId) && rawId > 0 ? await slugOf(rawId) : "";
  const catQ = rawSlug ? `cat=${encodeURIComponent(rawSlug)}&` : "";
  if (!parsed.success) {
    redirect(`/catalog/terms?${catQ}error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Invalid")}`);
  }
  const { category_id, body } = parsed.data;
  const slug = await slugOf(category_id);
  if (!slug) redirect("/catalog/terms?error=Unknown+category");
  await query(
    `insert into terms (category_id, body) values ($1,$2)
     on conflict (category_id) do update set body = excluded.body`,
    [category_id, body.replace(/\r\n/g, "\n")],
  );
  revalidatePath("/catalog/terms");
  redirect(`/catalog/terms?cat=${encodeURIComponent(slug)}&saved=1`);
}
