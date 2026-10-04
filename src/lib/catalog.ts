import { query, queryOne } from "./db";

export type Category = { id: number; slug: string; name: string; sort: number; active: boolean };
export type CatalogKind = "package" | "unit" | "addon";
export type CatalogItem = {
  id: number;
  category_id: number;
  kind: CatalogKind;
  name: string;
  description: string;
  price: number;
  unit_label: string | null;
  inclusions: string[];
  active: boolean;
  sort: number;
};

type Row = Omit<CatalogItem, "price" | "inclusions"> & { price: string; inclusions: unknown };

function mapItem(r: Row): CatalogItem {
  return {
    ...r,
    price: Number(r.price),
    inclusions: Array.isArray(r.inclusions) ? (r.inclusions as unknown[]).map(String) : [],
  };
}

const CAT_COLS = "id, slug, name, sort, active";

/** Active (visible) categories, for pickers. */
export async function listCategories(): Promise<Category[]> {
  return query<Category>(`select ${CAT_COLS} from categories where active order by sort, id`);
}

/** Every category including hidden ones, for management screens. */
export async function listAllCategories(): Promise<Category[]> {
  return query<Category>(`select ${CAT_COLS} from categories order by sort, id`);
}

export async function getCategoryBySlug(slug: string | undefined): Promise<Category | null> {
  if (!slug) return null;
  return queryOne<Category>(`select ${CAT_COLS} from categories where slug = $1`, [slug]);
}

/** All items of a category (incl. inactive) for the management UI. */
export async function listAllItemsForCategory(categoryId: number) {
  const rows = await query<Row>(
    "select * from catalog_items where category_id = $1 order by sort, id",
    [categoryId],
  );
  const items = rows.map(mapItem);
  return {
    packages: items.filter((i) => i.kind === "package"),
    units: items.filter((i) => i.kind === "unit"),
    addons: items.filter((i) => i.kind === "addon"),
  };
}

/** Active items only, grouped by kind. Used by the invoice builder. */
export async function getCatalogForCategory(categoryId: number) {
  const rows = await query<Row>(
    "select * from catalog_items where category_id = $1 and active order by sort, id",
    [categoryId],
  );
  const items = rows.map(mapItem);
  return {
    packages: items.filter((i) => i.kind === "package"),
    units: items.filter((i) => i.kind === "unit"),
    addons: items.filter((i) => i.kind === "addon"),
  };
}

export async function getTerms(categoryId: number): Promise<string> {
  const r = await queryOne<{ body: string }>("select body from terms where category_id = $1", [
    categoryId,
  ]);
  return r?.body ?? "";
}
