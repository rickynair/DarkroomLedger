"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/", label: "Dashboard", short: "Home", icon: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/invoices", label: "Invoices", short: "Invoices", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" },
  { href: "/quotes", label: "Quotes", short: "Quotes", icon: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5" },
  { href: "/clients", label: "Clients", short: "Clients", icon: "M16 20v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M10 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM20 20v-2a4 4 0 00-3-3.9" },
  { href: "/catalog", label: "Services", short: "Services", icon: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4" },
  { href: "/settings", label: "Settings", short: "Settings", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .5-1.5-1L15 4H9l-.5 2.5-1.5 1L5 7l-2 4 2 1v1l-2 1 2 4 2-.5 1.5 1L9 20h6l.5-2.5 1.5-1 2 .5 2-4-2-1z" },
];

export function Nav({ variant }: { variant: "top" | "bottom" }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  if (variant === "top")
    return (
      <nav className="hidden md:flex gap-1" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href}
            aria-current={active(n.href) ? "page" : undefined}
            className={`px-3 py-2 rounded-lg text-sm ${active(n.href) ? "bg-surface2 text-amber" : "text-muted hover:text-fg"}`}>
            {n.label}
          </Link>
        ))}
      </nav>
    );
  return (
    <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-surface border-t border-line grid grid-cols-6 pb-[env(safe-area-inset-bottom)]">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} aria-label={n.label} aria-current={active(n.href) ? "page" : undefined}
          className={`min-h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] leading-none ${active(n.href) ? "text-amber font-semibold" : "text-muted"}`}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.icon} /></svg>
          <span>{n.short}</span>
        </Link>
      ))}
    </nav>
  );
}
