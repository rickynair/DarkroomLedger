import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getCategoryBySlug, getTerms, listAllCategories } from "@/lib/catalog";
import { CategoryTabs } from "../CategoryTabs";
import { saveTerms } from "../actions";

type SP = Promise<{ cat?: string; error?: string; saved?: string }>;

export default async function TermsPage({ searchParams }: { searchParams: SP }) {
  await requireSession();
  const sp = await searchParams;
  const cats = await listAllCategories();
  const cat = (await getCategoryBySlug(sp.cat)) ?? cats[0];
  if (!cat) return <p className="text-muted">No categories found.</p>;
  const body = await getTerms(cat.id);

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="page-title">Terms &amp; conditions</h1>
        <Link href={`/catalog?cat=${cat.slug}`} className="btn btn-ghost text-sm">Back to services</Link>
      </div>
      <CategoryTabs cats={cats} current={cat.slug} base="/catalog/terms" />
      {sp.error && <p role="alert" className="card border-bad text-bad text-sm">{sp.error}</p>}
      {sp.saved && <p role="status" className="text-ok text-sm" data-testid="terms-saved">Terms saved.</p>}
      <form action={saveTerms} className="card grid gap-3" key={cat.id}>
        <input type="hidden" name="category_id" value={cat.id} />
        <div>
          <label className="label" htmlFor="terms-body">{cat.name} terms (printed on invoices and quotes)</label>
          <textarea id="terms-body" name="body" className="textarea" rows={14} maxLength={10000}
            defaultValue={body} data-testid="terms-body" />
        </div>
        <button className="btn w-full sm:w-auto sm:justify-self-end" data-testid="terms-save">Save terms</button>
      </form>
    </div>
  );
}
