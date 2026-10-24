"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICON, Icon } from "./icons";

type Item = { href: string; label: string; icon: string; match?: string[] };


// Mobile bottom bar: the five everyday places. Quotations and Services open from Home tiles.
// "Invoices" also stays active on /quotes (they share one tab, switched with Invoices | Quotes).
const BAR: Item[] = [
  { href: "/", label: "Home", icon: ICON.home },
  { href: "/bookings", label: "Bookings", icon: ICON.bookings, match: ["/gigs"] },
  { href: "/earnings", label: "Earnings", icon: ICON.earnings },
  { href: "/invoices", label: "Invoices", icon: ICON.invoices, match: ["/quotes"] },
  { href: "/clients", label: "Clients", icon: ICON.clients },
];
// Desktop top bar also lists Quotes and Services directly (there is room).
const TOP: Item[] = [
  BAR[0], BAR[1], BAR[2], { href: "/invoices", label: "Invoices", icon: ICON.invoices }, { href: "/quotes", label: "Quotes", icon: ICON.quotes },
  BAR[4], { href: "/catalog", label: "Services", icon: ICON.services },
];



export function Nav({ variant }: { variant: "top" | "bottom" }) {
  const path = usePathname();
  const active = (n: Item) => (n.href === "/" ? path === "/" : [n.href, ...(n.match ?? [])].some((h) => path === h || path.startsWith(`${h}/`)));

  if (variant === "top")
    return (
      <nav className="hidden lg:flex gap-1" aria-label="Main">
        {TOP.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active({ ...n, match: undefined }) ? "page" : undefined}
            className={`px-3 py-2 rounded-lg text-sm ${active({ ...n, match: undefined }) ? "bg-surface2 text-amber" : "text-muted hover:text-fg"}`}>
            {n.label}
          </Link>
        ))}
      </nav>
    );

  const tab = "min-h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] leading-none min-w-0 transition-colors";
  return (
    <>
      <nav aria-label="Main" className="lg:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] inset-x-2 mx-auto max-w-lg z-20 bg-surface border border-line rounded-[1.75rem] shadow-lg grid grid-cols-5 gap-0.5 p-1">
        {BAR.map((n) => (
          <Link key={n.href} href={n.href} aria-label={n.label} aria-current={active(n) ? "page" : undefined}
            className={`${tab} ${active(n) ? "bg-accent-solid text-[color:var(--on-accent)] font-semibold" : "text-muted hover:text-fg"}`}>
            <Icon d={n.icon} />
            <span className="truncate max-w-full">{n.label}</span>
          </Link>
        ))}
      </nav>
      <div className="hidden md:block lg:hidden h-20" aria-hidden="true" />
    </>
  );
}
