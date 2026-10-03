import { rm } from "@/lib/money";
import type { CatalogItem, CatalogKind } from "@/lib/catalog";
import { deleteItem, saveItem, toggleItem } from "./actions";

const KIND_LABEL: Record<CatalogKind, string> = { package: "package", unit: "service", addon: "add-on" };

export function ItemForm({
  kind,
  categoryId,
  item,
}: {
  kind: CatalogKind;
  categoryId: number;
  item?: CatalogItem;
}) {
  const idp = `${kind}-${item?.id ?? "new"}`;
  return (
    <form action={saveItem} className="grid gap-3" data-testid={`${kind}-form`}>
      <input type="hidden" name="category_id" value={categoryId} />
      <input type="hidden" name="kind" value={kind} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <div>
        <label className="label" htmlFor={`${idp}-name`}>Name</label>
        <input id={`${idp}-name`} name="name" className="input" required maxLength={120}
          defaultValue={item?.name} data-testid={`${kind}-name`} />
      </div>
      <div className={kind === "unit" ? "grid grid-cols-2 gap-3" : ""}>
        <div>
          <label className="label" htmlFor={`${idp}-price`}>Price (RM)</label>
          <input id={`${idp}-price`} name="price" className="input" required inputMode="decimal"
            pattern="\d{1,9}(\.\d{1,2})?" title="e.g. 1500 or 1500.50"
            defaultValue={item ? item.price.toFixed(2) : ""} data-testid={`${kind}-price`} />
        </div>
        {kind === "unit" && (
          <div>
            <label className="label" htmlFor={`${idp}-unit`}>Unit label</label>
            <input id={`${idp}-unit`} name="unit_label" className="input" required maxLength={60}
              placeholder="per hour" defaultValue={item?.unit_label ?? ""} data-testid="unit-label" />
          </div>
        )}
      </div>
      <div>
        <label className="label" htmlFor={`${idp}-desc`}>Description (optional)</label>
        <input id={`${idp}-desc`} name="description" className="input" maxLength={500}
          defaultValue={item?.description} data-testid={`${kind}-description`} />
      </div>
      {kind === "package" && (
        <div>
          <label className="label" htmlFor={`${idp}-inc`}>Inclusions (one per line)</label>
          <textarea id={`${idp}-inc`} name="inclusions" className="textarea" rows={6}
            placeholder={"8 hours coverage\n2 photographers\n300 edited photos"}
            defaultValue={item?.inclusions.join("\n")} data-testid="package-inclusions" />
        </div>
      )}
      <button className="btn" data-testid={`${kind}-save`}>{item ? "Save changes" : `Add ${KIND_LABEL[kind]}`}</button>
    </form>
  );
}

export function ItemCard({ item }: { item: CatalogItem }) {
  return (
    <li className={`card ${item.active ? "" : "opacity-60"}`} data-testid={`${item.kind}-card`}>
      <details>
        <summary className="list-none cursor-pointer min-h-11 flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-semibold break-words">
              {item.name}
              {!item.active && <span className="badge badge-draft ml-2">Inactive</span>}
            </span>
            {item.description && <span className="block text-xs text-muted mt-0.5">{item.description}</span>}
          </span>
          <span className="text-right shrink-0">
            <span className="block font-semibold text-amber">{rm(item.price)}</span>
            {item.kind === "unit" && <span className="block text-xs text-muted">{item.unit_label}</span>}
          </span>
        </summary>
        {item.kind === "package" && item.inclusions.length > 0 && (
          <ul className="mt-2 text-sm text-muted list-disc pl-5 space-y-0.5">
            {item.inclusions.map((i, n) => <li key={n}>{i}</li>)}
          </ul>
        )}
        <div className="mt-4 border-t border-line pt-4 grid gap-3">
          <ItemForm kind={item.kind} categoryId={item.category_id} item={item} />
          <div className="grid grid-cols-2 gap-3">
            <form action={toggleItem}>
              <input type="hidden" name="id" value={item.id} />
              <button className="btn btn-ghost w-full" data-testid={`${item.kind}-toggle`}>
                {item.active ? "Deactivate" : "Activate"}
              </button>
            </form>
            <form action={deleteItem}>
              <input type="hidden" name="id" value={item.id} />
              <button className="btn btn-danger w-full" data-testid={`${item.kind}-delete`}>Delete</button>
            </form>
          </div>
        </div>
      </details>
    </li>
  );
}
