"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/invoices", label: "Invoices" },
  { href: "/quotes", label: "Quotes" },
  { href: "/clients", label: "Clients" },
  { href: "/catalog", label: "Services" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ variant }: { variant: "top" | "bottom" }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  if (variant === "top")
    return (
      <nav className="hidden md:flex gap-1" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href}
            className={`px-3 py-2 rounded-lg text-sm ${active(n.href) ? "bg-surface2 text-amber" : "text-muted hover:text-fg"}`}>
            {n.label}
          </Link>
        ))}
      </nav>
    );
  return (
    <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-surface border-t border-line grid grid-cols-6">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href}
          className={`py-3 text-center text-[11px] ${active(n.href) ? "text-amber" : "text-muted"}`}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
