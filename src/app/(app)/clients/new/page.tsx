import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { ICON, Icon } from "@/components/icons";
import { parseKind, safeNext } from "@/lib/clients";
import { ClientForm } from "../ClientForm";
import { createClient } from "../actions";

const CHOICES = [
  { kind: "own", icon: ICON.ownProject, title: "Own project", text: "A client of my business. I send quotes and invoices, and track bookings and payments." },
  { kind: "freelance", icon: ICON.freelance, title: "Freelance", text: "Someone who hires me to shoot. They pay me per job." },
] as const;

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[]; next?: string | string[] }> }) {
  await requireSession();
  const sp = await searchParams;
  const kind = parseKind(Array.isArray(sp.kind) ? sp.kind[0] : sp.kind);
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const next = safeNext(rawNext);
  if (!kind) {
    return (
      <div className="grid gap-4 max-w-2xl">
        <h1 className="page-title">New client</h1>
        <p className="text-muted">What kind of client is this?</p>
        <div className="grid gap-3 sm:grid-cols-2" data-testid="client-kind-chooser">
          {CHOICES.map((c) => (
            <Link key={c.kind} href={`/clients/new?kind=${c.kind}${next ? `&next=${encodeURIComponent(next)}` : ""}`} data-testid={`kind-${c.kind}`}
              className="card hover:bg-surface2 grid gap-2 min-h-32 content-start">
              <span className="text-amber"><Icon d={c.icon} size={32} /></span>
              <span className="text-lg font-semibold">{c.title}</span>
              <span className="text-sm text-muted">{c.text}</span>
            </Link>
          ))}
        </div>
        <div><Link href="/clients" className="btn btn-ghost">Cancel</Link></div>
      </div>
    );
  }
  return (
    <div className="grid gap-4 max-w-2xl">
      <div className="grid gap-1">
        <h1 className="page-title">{kind === "freelance" ? "New freelance client" : "New client"}</h1>
        <Link href="/clients/new" className="text-sm text-amber underline min-h-11 inline-flex items-center w-fit" data-testid="kind-change">
          {kind === "freelance" ? "Freelance" : "Own project"} · change
        </Link>
      </div>
      <ClientForm action={createClient} kind={kind} next={kind === "freelance" ? next ?? undefined : undefined} />
    </div>
  );
}
