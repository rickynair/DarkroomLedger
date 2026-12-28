"use client";
import { useState, useTransition } from "react";
import { FormSheet } from "@/components/ui/FormSheet";
import { useToast } from "@/components/ui/Toast";
import { rm } from "@/lib/money";
import { createInvoicesAction } from "./actions";

export type Group = { key: string; client: string; total: number; jobs: { id: number; label: string; total: number }[] };

/** One row per client with two or more shot, unpaid, uninvoiced jobs. One draft invoice per job. */
export function InvoiceAll({ groups }: { groups: Group[] }) {
  const toast = useToast();
  const [open, setOpen] = useState<Group | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState<string[]>([]);
  const run = (g: Group) => start(async () => {
    setFailed([]);
    const r = await createInvoicesAction(g.jobs.map((j) => j.id)).catch(() => null);
    setOpen(null);
    if (!r) { setFailed(["Couldn't finish. Check the jobs below before trying again."]); return; }
    if (r.failed.length) setFailed([`Created ${r.created} of ${g.jobs.length} draft invoices. Not created:`, ...r.failed]);
    else toast({ message: `Created ${r.created} draft invoices.` });
  });
  return (
    <>
      {failed.length > 0 && (
        <div role="alert" className="card border-bad text-sm grid gap-1" data-testid="invoice-all-failed">
          {failed.map((f, i) => <p key={i} className="break-words">{f}</p>)}
        </div>
      )}
      {groups.map((g) => (
        <button key={g.key} type="button" className="btn btn-ghost w-full" onClick={() => setOpen(g)} data-testid={`invoice-all-${g.key}`}>
          <span>Invoice all {g.jobs.length} for {g.client} · <span className="whitespace-nowrap">{rm(g.total)}</span></span>
        </button>
      ))}
      {open && (
        <FormSheet title={`Invoice ${open.client}`} onClose={() => setOpen(null)} testid="invoice-all-sheet">
          <div className="grid gap-4">
            <p className="text-sm">Creates {open.jobs.length} draft invoices, one per job. Nothing is sent.</p>
            <ul className="list-none m-0 p-0 border-y border-line divide-y divide-line">
              {open.jobs.map((j) => <li key={j.id} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{j.label}</span><span className="shrink-0 tabular-nums">{rm(j.total)}</span></li>)}
            </ul>
            <p className="flex justify-between gap-3 font-semibold"><span>Total</span><span className="tabular-nums">{rm(open.total)}</span></p>
            <button type="button" className="btn" disabled={pending} onClick={() => run(open)} data-testid="invoice-all-confirm">{pending ? "Creating…" : `Create ${open.jobs.length} draft invoices`}</button>
          </div>
        </FormSheet>
      )}
    </>
  );
}
