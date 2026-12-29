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
    `update catalog_items i set active = not i.active from categories c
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

/* ---------------------------- categories ---------------------------- */

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "category";

function manageUrl(params: Record<string, string>) {
  const q = new URLSearchParams({ manage: "1", ...params });
  return `/catalog?${q.toString()}`;
}

const CatName = z.string().trim().min(1, "Category name is required").max(60, "Category name is too long (max 60 characters)");

async function normalizeSort(order: number[]) {
  for (let i = 0; i < order.length; i++) await query("update categories set sort=$1 where id=$2", [i + 1, order[i]]);
}

// Neutral wording for a new category. Copying the Wedding terms here put "wedding date" on birthdays and dinners.
const STARTER_TERMS = `1. A non-refundable booking deposit is required to secure your event date.
2. The 2nd payment and balance must be settled by the dates in the payment schedule. The balance is due at least 7 days before the event.
3. Edited photos are delivered within 6-8 weeks after the event. Express delivery is available as an add-on.
4. Rescheduling is allowed once with at least 30 days' notice, subject to availability.
5. Coverage beyond the contracted hours is charged per additional hour.
6. Outstation travel and accommodation are billed separately.`;

export async function addCategory(formData: FormData) {
  await requireSession();
  const parsed = CatName.safeParse(formData.get("name"));
  if (!parsed.success) redirect(manageUrl({ error: parsed.error.issues[0].message }));
  const name = parsed.data;
  const dup = await queryOne("select 1 from categories where lower(name) = lower($1)", [name]);
  if (dup) redirect(manageUrl({ error: `A category named "${name}" already exists`, name }));
  const base = slugify(name);
  let slug = base;
  for (let n = 2; await queryOne("select 1 from categories where slug=$1", [slug]); n++) slug = `${base}-${n}`;
  const row = await queryOne<{ id: number }>(
    `insert into categories (slug, name, sort, active)
     values ($1,$2,coalesce((select max(sort)+1 from categories),1),true) returning id`,
    [slug, name],
  );
  await query(
    "insert into terms (category_id, body) values ($1, $2) on conflict do nothing",
    [row!.id, STARTER_TERMS],
  );
  revalidatePath("/", "layout");
  redirect(manageUrl({ saved: "1", cat: slug }));
}

export async function renameCategory(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  const parsed = CatName.safeParse(formData.get("name"));
  if (!Number.isInteger(id)) redirect(manageUrl({ error: "Category not found" }));
  if (!parsed.success) redirect(manageUrl({ error: parsed.error.issues[0].message }));
  const dup = await queryOne("select 1 from categories where lower(name)=lower($1) and id<>$2", [parsed.data, id]);
  if (dup) redirect(manageUrl({ error: `A category named "${parsed.data}" already exists` }));
  await query("update categories set name=$1 where id=$2", [parsed.data, id]);
  revalidatePath("/", "layout");
  redirect(manageUrl({ saved: "1" }));
}

export async function moveCategory(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  const dir = formData.get("dir") === "up" ? -1 : 1;
  const rows = await query<{ id: number }>("select id from categories order by sort, id");
  const order = rows.map((r) => r.id);
  const i = order.indexOf(id);
  const j = i + dir;
  if (i >= 0 && j >= 0 && j < order.length) {
    [order[i], order[j]] = [order[j], order[i]];
    await normalizeSort(order);
  }
  revalidatePath("/", "layout");
  redirect(manageUrl({}));
}

export async function toggleCategory(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  if (Number.isInteger(id)) await query("update categories set active = not active where id=$1", [id]);
  revalidatePath("/", "layout");
  redirect(manageUrl({}));
}

export async function deleteCategory(formData: FormData) {
  await requireSession();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) redirect(manageUrl({ error: "Category not found" }));
  const used = await queryOne<{ items: string; docs: string; bookings: string }>(
    `select (select count(*) from catalog_items where category_id=$1)::text items,
            (select count(*) from documents where category_id=$1)::text docs,
            (select count(*) from bookings where category_id=$1)::text bookings`,
    [id],
  );
  if (used && (Number(used.items) || Number(used.docs) || Number(used.bookings)))
    redirect(manageUrl({ error: "This category has services, documents or bookings, so it can't be deleted. Hide it instead." }));
  await query("delete from categories where id=$1", [id]);
  revalidatePath("/", "layout");
  redirect(manageUrl({ deleted: "1" }));
}
