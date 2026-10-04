import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getCategoryBySlug, listAllCategories, listAllItemsForCategory, type CatalogKind } from "@/lib/catalog";
import { CategoryTabs } from "./CategoryTabs";
import { ItemCard, ItemForm } from "./ItemCard";
import { ManageCategories } from "./ManageCategories";

type SP = Promise<{ cat?: string; error?: string; saved?: string; deleted?: string; manage?: string; name?: string }>;

const SECTIONS: { kind: CatalogKind; key: "packages" | "units" | "addons"; title: string; hint: string; empty: string }[] = [
  { kind: "package", key: "packages", title: "Packages", hint: "Fixed price with a list of inclusions.", empty: "No packages yet." },
  { kind: "unit", key: "units", title: "Per-unit services", hint: "Priced per product, hour, photo, etc.", empty: "No per-unit services yet." },
  { kind: "addon", key: "addons", title: "Add-ons", hint: "Extras such as drone, extra hour or travel.", empty: "No add-ons yet." },
];

export default async function CatalogPage({ searchParams }: { searchParams: SP }) {
  await requireSession();
  const sp = await searchParams;
  const cats = await listAllCategories();
  const cat = (await getCategoryBySlug(sp.cat)) ?? cats[0];
  if (!cat) return <p className="text-muted">No categories found. Run npm run db:migrate.</p>;
  const data = await listAllItemsForCategory(cat.id);

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="page-title">Services &amp; packages</h1>
        <div className="flex gap-2 flex-wrap">
          <Link href={sp.manage ? `/catalog?cat=${cat.slug}` : `/catalog?manage=1&cat=${cat.slug}`} className="btn btn-ghost text-sm whitespace-nowrap" data-testid="cat-manage-open">
            {sp.manage ? "Close categories" : "Manage categories"}
          </Link>
          <Link href={`/catalog/terms?cat=${cat.slug}`} className="btn btn-ghost text-sm whitespace-nowrap" data-testid="terms-link">
            Terms &amp; conditions
          </Link>
        </div>
      </div>
      <CategoryTabs cats={cats} current={cat.slug} base="/catalog" />

      {sp.error && <p role="alert" className="card border-bad text-bad text-sm" data-testid="catalog-error">{sp.error}</p>}
      {sp.saved && <p role="status" className="text-ok text-sm" data-testid="catalog-saved">Saved.</p>}
      {sp.deleted && <p role="status" className="text-ok text-sm">Deleted.</p>}

      {sp.manage && <ManageCategories cats={cats} prefillName={sp.name} />}

      <h2 className="text-lg font-semibold -mb-2 text-muted">{cat.name}{!cat.active && <span className="badge badge-draft ml-2">Hidden</span>}</h2>
      {SECTIONS.map((s) => (
        <section key={s.kind} aria-labelledby={`h-${s.kind}`} className="grid gap-3" data-testid={`section-${s.kind}`}>
          <div>
            <h3 id={`h-${s.kind}`} className="font-semibold text-amber">{s.title}</h3>
            <p className="text-xs text-muted">{s.hint}</p>
          </div>
          {data[s.key].length === 0 ? (
            <p className="card text-sm text-muted">{s.empty}</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {data[s.key].map((i) => <ItemCard key={i.id} item={i} />)}
            </ul>
          )}
          <details className="card" data-testid={`add-${s.kind}`}>
            <summary className="cursor-pointer min-h-11 flex items-center font-semibold">
              + Add {s.kind === "unit" ? "service" : s.kind === "addon" ? "add-on" : "package"}
            </summary>
            <div className="mt-3"><ItemForm kind={s.kind} categoryId={cat.id} /></div>
          </details>
        </section>
      ))}
    </div>
  );
}
