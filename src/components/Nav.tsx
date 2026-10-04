"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "./nav-actions";

type Item = { href: string; label: string; short: string; icon: string };

const ICON = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  bookings: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  invoices: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  quotes: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  clients: "M16 20v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M10 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM20 20v-2a4 4 0 00-3-3.9",
  services: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4",
  gigs: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .5-1.5-1L15 4H9l-.5 2.5-1.5 1L5 7l-2 4 2 1v1l-2 1 2 4 2-.5 1.5 1L9 20h6l.5-2.5 1.5-1 2 .5 2-4-2-1z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  logout: "M9 4H5v16h4M16 8l4 4-4 4M20 12H9",
};

export const NAV: Item[] = [
  { href: "/", label: "Home", short: "Home", icon: ICON.home },
  { href: "/bookings", label: "Bookings", short: "Bookings", icon: ICON.bookings },
  { href: "/invoices", label: "Invoices", short: "Invoices", icon: ICON.invoices },
  { href: "/quotes", label: "Quotes", short: "Quotes", icon: ICON.quotes },
  { href: "/clients", label: "Clients", short: "Clients", icon: ICON.clients },
  { href: "/catalog", label: "Services", short: "Services", icon: ICON.services },
  { href: "/gigs", label: "Gigs", short: "Gigs", icon: ICON.gigs },
  { href: "/settings", label: "Settings", short: "Settings", icon: ICON.settings },
];
const byHref = (h: string) => NAV.find((n) => n.href === h)!;
const PRIMARY = ["/", "/bookings", "/invoices", "/clients"].map(byHref);
const MORE = ["/quotes", "/catalog", "/gigs", "/settings"].map(byHref);

const Icon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function Nav({ variant }: { variant: "top" | "bottom" }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path; // sheet closes automatically when the route changes
  const moreBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
      wasOpen.current = true;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      moreBtn.current?.focus();
    }
  }, [open]);

  if (variant === "top")
    return (
      <nav className="hidden lg:flex gap-1" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}
            className={`px-3 py-2 rounded-lg text-sm ${active(n.href) ? "bg-surface2 text-amber" : "text-muted hover:text-fg"}`}>
            {n.label}
          </Link>
        ))}
      </nav>
    );

  const tab = "min-h-14 flex flex-col items-center justify-center gap-0.5 text-[11px] leading-none min-w-0";
  const moreActive = MORE.some((m) => active(m.href));

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") { setOpenAt(null); return; }
    if (e.key !== "Tab") return;
    const els = Array.from(sheet.current?.querySelectorAll<HTMLElement>("a,button") ?? []);
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  return (
    <>
      <nav aria-label="Main" className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-surface border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        {PRIMARY.map((n) => (
          <Link key={n.href} href={n.href} aria-label={n.label} aria-current={active(n.href) ? "page" : undefined}
            className={`${tab} ${active(n.href) ? "text-amber font-semibold" : "text-muted"}`}>
            <Icon d={n.icon} />
            <span className="truncate max-w-full">{n.short}</span>
          </Link>
        ))}
        <button ref={moreBtn} type="button" data-testid="nav-more" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpenAt(path)} className={`${tab} ${moreActive || open ? "text-amber font-semibold" : "text-muted"}`}>
          <Icon d={ICON.more} />
          <span>More</span>
        </button>
      </nav>
      <div className="hidden md:block lg:hidden h-16" aria-hidden="true" />
      {open && (
        <div className="lg:hidden fixed inset-0 z-30" onKeyDown={onKey}>
          <button type="button" tabIndex={-1} aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setOpenAt(null)} />
          <div ref={sheet} role="dialog" aria-modal="true" aria-label="More" data-testid="nav-more-sheet"
            className="absolute bottom-0 inset-x-0 bg-surface border-t border-line rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] grid gap-1">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-semibold">More</h2>
              <button type="button" className="min-h-11 px-3 text-sm text-muted" onClick={() => setOpenAt(null)}>Close</button>
            </div>
            {MORE.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} data-testid={`nav-more-${n.label.toLowerCase()}`}
                className={`min-h-14 flex items-center gap-3 px-3 rounded-lg ${active(n.href) ? "bg-surface2 text-amber" : "hover:bg-surface2"}`}>
                <Icon d={n.icon} /> {n.label}
              </Link>
            ))}
            <form action={logoutAction}>
              <button type="submit" data-testid="nav-more-logout" className="w-full min-h-14 flex items-center gap-3 px-3 rounded-lg text-bad hover:bg-surface2 text-left">
                <Icon d={ICON.logout} /> Log out
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
