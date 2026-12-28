"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { JobKindDialog } from "./home/AddJob";

const ITEMS = [
  { href: "/jobs/new", label: "Add job" },
  { href: "/invoices/new", label: "New invoice" },
  { href: "/earnings/expenses", label: "Add expense" },
  { href: "/tasks", label: "To-do" },
];
// Only on list screens. Home, Freelance and Own jobs have their own add buttons.
const SHOW = ["/money", "/clients", "/tasks"];

/** Lives in the sticky header so it never covers page content. */
export function QuickAdd() {
  const path = usePathname();
  // Remembering where the menu was opened closes it on any navigation.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = openAt === path;
  const dismiss = () => { setOpenAt(null); trigger.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenAt(null);
      trigger.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!SHOW.includes(path)) return null;
  return (
    <div className="relative shrink-0" data-testid="quick-add">
      {/* Catches the outside tap, so it closes the menu without pressing what is underneath. */}
      {open && <div className="fixed inset-0" aria-hidden="true" onClick={dismiss} />}
      <button ref={trigger} type="button" aria-expanded={open} aria-label={open ? "Close add menu" : "Add new"} onClick={() => setOpenAt(open ? null : path)} data-testid="quick-add-btn"
        className="relative size-11 rounded-lg bg-accent-solid text-[color:var(--on-accent)] text-2xl leading-none grid place-items-center">
        <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-45" : ""}`}>+</span>
      </button>
      {open && (
        <ul className="card absolute right-0 top-full mt-2 w-48 grid gap-0 p-1 m-0 list-none shadow-lg" role="menu" aria-label="Add something">
          {ITEMS.map((i) => {
            const job = i.href === "/jobs/new";
            return (
              // The sidebar already holds "Add job" from md up.
              <li key={i.href} role="none" className={job ? "md:hidden" : undefined}>
                <Link role="menuitem" href={i.href} className="min-h-11 px-4 flex items-center rounded-lg hover:bg-surface2 text-sm font-semibold"
                  aria-haspopup={job ? "dialog" : undefined}
                  onClick={(e) => {
                    setOpenAt(null);
                    if (job && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
                      e.preventDefault();
                      trigger.current?.focus(); // the dialog returns focus here when it closes
                      setAsking(true);
                    }
                  }}
                  data-testid={job ? "quick-jobs" : `quick-${i.href.split("/")[1] === "earnings" ? "expense" : i.href.split("/")[1]}`}>{i.label}</Link>
              </li>
            );
          })}
        </ul>
      )}
      {/* A native modal sits in the top layer, so the header cannot clip it. */}
      {asking && <JobKindDialog onClose={() => setAsking(false)} />}
    </div>
  );
}
