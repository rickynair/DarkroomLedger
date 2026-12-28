import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { Icon, ICON } from "@/components/icons";
import { logoutAction } from "@/components/nav-actions";

const GROUPS: { title: string; items: { href: string; id: string; label: string; hint: string; icon: string }[] }[] = [
  {
    title: "Your business",
    items: [
      { href: "/clients", id: "clients", label: "Clients", hint: "Contacts, history and documents", icon: ICON.clients },
      { href: "/catalog", id: "services", label: "Services", hint: "Packages, prices and add-ons", icon: ICON.services },
      { href: "/settings", id: "settings", label: "Settings", hint: "Business details, Google Calendar, backups", icon: ICON.settings },
    ],
  },
  {
    title: "Tools",
    items: [
      { href: "/tasks", id: "todos", label: "To-do list", hint: "Tasks and client special dates", icon: ICON.todo },
      { href: "/earnings/expenses", id: "expenses", label: "Expenses", hint: "Gear, travel, software", icon: ICON.expense },
      { href: "/bookings/board", id: "board", label: "Board view", hint: "Own jobs by stage, busy months", icon: ICON.bookings },
      { href: "/bookings/vendors", id: "vendors", label: "People I pay", hint: "Second shooters, editors, vendors", icon: ICON.clients },
    ],
  },
  {
    title: "Documents",
    items: [
      { href: "/catalog/terms", id: "terms", label: "Terms & conditions", hint: "Printed on quotes and invoices", icon: ICON.invoices },
    ],
  },
];

/** Rarely used screens. Tools not listed here sit where they are used (Money, Freelance, Home, Settings > Advanced). */
export default async function MorePage() {
  await requireSession();
  return (
    <div className="grid gap-5 max-w-2xl">
      <h1 className="page-title">More</h1>
      {GROUPS.map((g) => (
        <section key={g.title} className="grid gap-2" aria-label={g.title}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</h2>
          <ul className="grid gap-2 list-none p-0 m-0">
            {g.items.map((i) => (
              <li key={i.id}>
                <Link href={i.href} data-testid={`more-${i.id}`} className="card flex items-center gap-3 min-h-14 hover:bg-surface2">
                  <span className="text-amber shrink-0"><Icon d={i.icon} size={22} /></span>
                  <span className="grid min-w-0"><span className="font-semibold">{i.label}</span><span className="text-xs text-muted">{i.hint}</span></span>
                  <span className="ml-auto text-muted" aria-hidden="true">&rsaquo;</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <form action={logoutAction}>
        <button type="submit" className="btn btn-ghost w-full sm:w-auto text-badtext" data-testid="more-logout">Log out</button>
      </form>
    </div>
  );
}
