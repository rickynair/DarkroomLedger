import Link from "next/link";
import type { Category } from "@/lib/catalog";

export function CategoryTabs({ cats, current, base }: { cats: Category[]; current: string; base: string }) {
  return (
    <nav aria-label="Categories" className="-mx-4 px-4 overflow-x-auto">
      <ul className="flex gap-2 w-max">
        {cats.map((c) => (
          <li key={c.id}>
            <Link
              href={`${base}?cat=${c.slug}`}
              data-testid={`cat-tab-${c.slug}`}
              aria-current={c.slug === current ? "page" : undefined}
              className={`inline-flex items-center min-h-11 px-4 rounded-full border text-sm whitespace-nowrap ${
                c.slug === current
                  ? "border-amber text-amber bg-surface2"
                  : "border-line text-muted hover:text-fg"
              }`}
            >
              {c.name.replace(" Photography", "")}{!c.active ? " (hidden)" : ""}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
