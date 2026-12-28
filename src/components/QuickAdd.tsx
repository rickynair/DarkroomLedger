"use client";
import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/jobs/new", label: "Add job" },
  { href: "/invoices/new", label: "New invoice" },
  { href: "/earnings/expenses", label: "Add expense" },
  { href: "/tasks", label: "To-do" },
];
// Only on the main list screens, so it never sits on top of a form. Home has its own round action buttons.
const SHOW = ["/freelance", "/own", "/money", "/clients", "/tasks"];

export function QuickAdd() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  if (!SHOW.includes(path)) return null;
  return (
    <div className="fixed right-4 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] md:bottom-6 z-30 grid justify-items-end gap-2" data-testid="quick-add">
      {open && (
        <ul className="card grid gap-0 p-1 m-0 list-none shadow-lg" role="menu" aria-label="Add something">
          {ITEMS.map((i) => (i.href === "/jobs/new" && (path === "/freelance" || path === "/own") ? { ...i, href: `${path}/new` } : i)).map((i) => (
            <li key={i.href} role="none">
              <Link role="menuitem" href={i.href} onClick={() => setOpen(false)} className="min-h-11 px-4 flex items-center rounded-lg hover:bg-surface2 text-sm font-semibold" data-testid={i.label === "Add job" ? "quick-jobs" : `quick-${i.href.split("/")[1] === "earnings" ? "expense" : i.href.split("/")[1]}`}>{i.label}</Link>
            </li>
          ))}
        </ul>
      )}
      <button type="button" aria-expanded={open} aria-label={open ? "Close add menu" : "Add new"} onClick={() => setOpen((o) => !o)} data-testid="quick-add-btn"
        className="size-14 rounded-full bg-accent-solid text-[color:var(--on-accent)] text-3xl leading-none grid place-items-center shadow-lg">
        <span aria-hidden="true" className={open ? "rotate-45 transition-transform" : "transition-transform"}>+</span>
      </button>
    </div>
  );
}
