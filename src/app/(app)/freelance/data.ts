import { cache } from "react";
import { listGigs, type GigWithInvoice } from "@/lib/gigs";
import { listDocuments } from "@/lib/documents";
import { listClients, type Client } from "@/lib/clients";
import { previewGigInvoiceLines } from "@/lib/gigInvoice";
import { getMsgBiz } from "@/lib/reminders";
import { jobNextStep } from "@/lib/nextstep";
import { appOrigin } from "@/lib/google/config";
import { sharePath } from "@/lib/share";
import { reachPhone, waLink } from "@/lib/whatsapp";
import { todayKL } from "@/lib/dates";
import { round2 } from "@/lib/money";
import { stageOf, type JobView, type Stage } from "@/lib/freelance";

export type Job = { id: number; date: string | null; stage: Stage; gig: GigWithInvoice; view: JobView; client: Client | null };

/** Every freelance job with what its row and detail show. Cached for the request, so list and detail share it. */
export const loadJobs = cache(async () => {
  const [gigs, invoices, clients, biz, origin] = await Promise.all([
    listGigs({ sort: "asc" }), listDocuments({ type: "invoice" }), listClients("", "freelance"), getMsgBiz(), appOrigin(),
  ]);
  const lines = await previewGigInvoiceLines(gigs);
  const today = todayKL();
  const byName = new Map<string, Client>();
  for (const c of [...clients].sort((a, b) => b.id - a.id)) {
    if (c.company?.trim()) byName.set(c.company.trim().toLowerCase(), c);
    byName.set(c.name.trim().toLowerCase(), c);
  }
  const jobs: Job[] = gigs.map((g) => {
    const mine = invoices.filter((d) => d.gigId === g.id);
    const live = mine.filter((d) => d.storedStatus !== "draft" && d.storedStatus !== "void");
    const linked = live.length > 0;
    const open = live.filter((d) => d.balance > 0.005);
    const paid = linked ? open.length === 0 : g.paid;
    const own = g.client_id ? clients.find((c) => c.id === g.client_id) : undefined;
    const client = own ?? byName.get(g.owner_name.trim().toLowerCase()) ?? null;
    const who = g.owner_name.trim() || own?.name.trim() || "";
    const l = lines.get(g.id)!;
    const phone = reachPhone(own?.phone, g.owner_contact);
    const wa = waLink(phone);
    const digits = (phone || g.owner_contact.match(/\+?\d[\d ().-]{5,}\d/)?.[0] || "").replace(/[^\d+]/g, "");
    // The job's invoice goes to the same number, so sending never asks for one the job already holds.
    const sendable = mine.map((d) => (d.clientId === g.client_id && !d.clientPhone?.trim() ? { ...d, clientPhone: phone || null } : d));
    const view: JobView = {
      id: g.id, name: g.name, who, location: g.location, date: g.shoot_date,
      amount: g.invoice?.counted ? g.invoice.total : g.payment_amount,
      done: g.done, doneAt: g.done_at, photos: g.photos_handover === "Complete", paid, paidDate: g.paid_date, linked, openCount: open.length,
      invoice: g.invoice && { id: g.invoice.id, number: g.invoice.number, status: g.invoice.status, total: g.invoice.total },
      step: g.invoice ? jobNextStep({ kind: "freelance", id: g.id, status: "Awaiting payment" }, sendable, { biz, link: (id) => `${origin}${sharePath(id)}`, today }) : null,
      canInvoice: !!(g.client_id || g.owner_name.trim()),
      client: client?.name.trim() ?? g.owner_name.trim(),
      reach: wa ? { kind: "whatsapp", href: wa } : digits.length >= 7 ? { kind: "call", href: `tel:${digits}` } : null,
      lines: l, total: round2(l.reduce((s, x) => s + x.amount, 0)),
    };
    return { id: g.id, date: g.shoot_date, stage: stageOf({ done: g.done, shootDate: g.shoot_date, photos: view.photos, paid }, today), gig: g, view, client: own ?? null };
  });
  return { jobs, today };
});
