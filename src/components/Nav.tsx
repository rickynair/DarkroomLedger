"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { JobKind } from "@/lib/jobs";
import { SECTION_COOKIE, newJobHref } from "@/lib/section";
import { AddJobLink } from "./home/AddJob";
import { ICON, Icon } from "./icons";
import { Logo } from "./Logo";

type Tab = "home" | "freelance" | "own" | "money" | "more";

// Same five destinations on the phone bar and the desktop sidebar. Own jobs = own bookings (incl. board and vendors).
const ITEMS: { tab: Tab; href: string; label: string; icon: string; match: string[] }[] = [
  { tab: "home", href: "/", label: "Home", icon: ICON.home, match: [] },
  { tab: "freelance", href: "/freelance", label: "Freelance", icon: ICON.freelance, match: ["/freelance", "/gigs"] },
  { tab: "own", href: "/own", label: "Own jobs", icon: ICON.ownProject, match: ["/own", "/bookings"] },
  { tab: "money", href: "/money", label: "Money", icon: ICON.money, match: ["/money", "/earnings", "/invoices", "/quotes", "/pdf"] },
  { tab: "more", href: "/more", label: "More", icon: ICON.more, match: ["/more", "/clients", "/catalog", "/settings", "/tasks", "/reminders", "/calendar"] },
];

/** Exactly one tab for every page; anything unlisted counts as More. */
function useTab(): Tab {
  const path = usePathname();
  const kind = useSearchParams().get("kind");
  if (path === "/") return "home";
  if (path === "/jobs/new") return kind === "freelance" || kind === "own" ? kind : "home";
  return ITEMS.find((i) => i.match.some((h) => path === h || path.startsWith(`${h}/`)))?.tab ?? "more";
}

const sectionOf = (t: Tab): JobKind | null => (t === "freelance" || t === "own" ? t : null);

export function Sidebar({ name }: { name: string }) {
  const tab = useTab();
  const section = sectionOf(tab);
  return (
    <aside className="hidden md:flex flex-col gap-3 w-52 xl:w-56 shrink-0 sticky top-0 h-dvh overflow-y-auto bg-surface border-r border-line p-3">
      <Link href="/" className="flex items-center gap-2 min-h-11">
        <Logo />
        <span className="font-bold text-sm leading-tight min-w-0 break-words" data-testid="nav-business">{name}</span>
      </Link>
      {section
        ? <Link href={newJobHref(section)} className="btn min-h-11" data-testid="nav-add-job"><Icon d={ICON.plus} size={18} /> Add job</Link>
        : <AddJobLink className="btn min-h-11" testid="nav-add-job"><Icon d={ICON.plus} size={18} /> Add job</AddJobLink>}
      <nav aria-label="Main" className="grid gap-1" data-testid="nav-sidebar">
        {ITEMS.map((n) => (
          <Link key={n.tab} href={n.href} aria-current={tab === n.tab ? "page" : undefined}
            className={`min-h-11 px-3 flex items-center gap-3 rounded-lg text-sm transition-colors ${tab === n.tab ? "bg-accent-solid text-[color:var(--on-accent)] font-semibold" : "text-muted hover:text-fg hover:bg-surface2"}`}>
            <Icon d={n.icon} size={20} />
            {n.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

export function BottomBar() {
  const tab = useTab();
  return (
    <nav aria-label="Main" data-testid="nav-bottom" className="md:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] inset-x-2 mx-auto max-w-lg z-20 bg-surface border border-line rounded-[1.75rem] shadow-lg grid grid-cols-5 gap-0.5 p-1">
      {ITEMS.map((n) => (
        <Link key={n.tab} href={n.href} aria-label={n.label} aria-current={tab === n.tab ? "page" : undefined}
          className={`min-h-14 min-w-0 rounded-3xl flex flex-col items-center justify-center gap-1 text-xs leading-none whitespace-nowrap transition-colors ${tab === n.tab ? "bg-accent-solid text-[color:var(--on-accent)] font-semibold" : "text-muted hover:text-fg"}`}>
          <Icon d={n.icon} />
          <span>{n.label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Remembers the section being visited, and `N` opens "New job" in it. Rendered once. */
export function NavEffects() {
  const path = usePathname();
  const router = useRouter();
  const section = sectionOf(useTab());

  // Set here, not in proxy.ts: link prefetches would record sections nobody opened. a new-job form is not a visit.
  useEffect(() => {
    if (section && !path.endsWith("/new")) document.cookie = `${SECTION_COOKIE}=${section}; path=/; max-age=31536000; samesite=lax`;
  }, [path, section]);

  useEffect(() => {
    // Not on forms, where leaving would lose what was typed.
    if (!section || /\/(new|edit|fix)$/.test(path)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog'], dialog[open], [data-section-editing]")) return;
      e.preventDefault();
      router.push(newJobHref(section));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [path, section, router]);

  return null;
}
