import type { Category } from "@/lib/catalog";
import { addCategory, deleteCategory, moveCategory, renameCategory, toggleCategory } from "./actions";

export function ManageCategories({ cats, prefillName }: { cats: Category[]; prefillName?: string }) {
  return (
    <section className="card grid gap-4" aria-labelledby="mc-h" data-testid="cat-manage-panel">
      <h2 id="mc-h" className="font-semibold">Manage categories</h2>
      <form action={addCategory} className="grid gap-2 sm:grid-cols-[1fr_auto] items-end">
        <div>
          <label className="label" htmlFor="newcat">New category name</label>
          <input id="newcat" name="name" className="input" maxLength={60} required defaultValue={prefillName}
            placeholder="e.g. Maternity Photography" data-testid="category-name" />
        </div>
        <button className="btn" data-testid="category-save">Add category</button>
      </form>
      <ul className="grid gap-3">
        {cats.map((c, i) => (
          <li key={c.id} className={`border border-line rounded-xl p-3 grid gap-2 ${c.active ? "" : "opacity-70"}`} data-testid={`category-row-${c.id}`}>
            <form action={renameCategory} className="grid gap-2 sm:grid-cols-[1fr_auto] items-end">
              <input type="hidden" name="id" value={c.id} />
              <div>
                <label className="label" htmlFor={`cn-${c.id}`}>
                  Name {!c.active && <span className="badge badge-draft ml-1">Hidden</span>}
                  <span className="text-muted"> ({c.slug})</span>
                </label>
                <input id={`cn-${c.id}`} name="name" className="input" maxLength={60} required defaultValue={c.name}
                  data-testid={`category-name-${c.id}`} />
              </div>
              <button className="btn btn-ghost" data-testid={`category-save-${c.id}`}>Rename</button>
            </form>
            <div className="flex flex-wrap gap-2">
              <form action={moveCategory}>
                <input type="hidden" name="id" value={c.id} /><input type="hidden" name="dir" value="up" />
                <button className="btn btn-ghost" disabled={i === 0} aria-label={`Move ${c.name} up`} data-testid={`category-up-${c.id}`}>Up</button>
              </form>
              <form action={moveCategory}>
                <input type="hidden" name="id" value={c.id} /><input type="hidden" name="dir" value="down" />
                <button className="btn btn-ghost" disabled={i === cats.length - 1} aria-label={`Move ${c.name} down`} data-testid={`category-down-${c.id}`}>Down</button>
              </form>
              <form action={toggleCategory}>
                <input type="hidden" name="id" value={c.id} />
                <button className="btn btn-ghost" data-testid={`category-toggle-${c.id}`}>{c.active ? "Hide" : "Show"}</button>
              </form>
              <form action={deleteCategory}>
                <input type="hidden" name="id" value={c.id} />
                <button className="btn btn-danger" data-testid={`category-delete-${c.id}`}>Delete</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Hidden categories disappear from pickers but existing documents keep them. A category can only be deleted when it has no services, documents or bookings.</p>
    </section>
  );
}
