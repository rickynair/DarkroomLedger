"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { useToast } from "@/components/ui/Toast";
import { FormSheet } from "@/components/ui/FormSheet";
import { Icon } from "@/components/icons";
import { rm } from "@/lib/money";
import { dayLabel, shortDate, stageOf, STAGE_LABEL, type JobView } from "@/lib/freelance";
import { NextStepButton } from "../jobs/NextStepButton";
import { createInvoiceAction, saveGigPhoneAction, setDone, setPaid, setPhotos, undoInvoicePayment } from "./actions";

const FAILED = "Couldn't save that. Nothing was changed. Check your connection and try again.";
const BOX = "M5 5h14v14H5z";
const CHECKED = "M5 5h14v14H5zM8 12l3 3 5-6";
const base = "min-h-11 min-w-11 px-2 inline-flex items-center justify-center gap-1.5 rounded-[.6rem] border text-sm leading-tight text-center transition-colors hover:bg-surface2 disabled:opacity-60";
const cls = (on: boolean) => `${base} ${on ? "border-ok bg-surface2 font-semibold" : "border-line"}`;
const Mark = ({ on }: { on: boolean }) => <span className={`shrink-0 ${on ? "text-ok" : "text-muted"}`}><Icon d={on ? CHECKED : BOX} size={18} /></span>;

type State = { done: boolean; photos: boolean; paid: boolean; paidDate: string | null };
type Undo = () => Promise<void>;
const must = async (p: Promise<{ error?: string }>) => { const r = await p; if (r.error) throw new Error(r.error); };

/** Done, Photos given, Paid and Invoice for one job. `prefix` keeps test ids unique between list, table and detail. */
export function JobActions({ job, today, prefix = "", inline = false, fold = false }: { job: JobView; today: string; prefix?: string; inline?: boolean; fold?: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [s, patch] = useOptimistic<State, Partial<State>>(
    { done: job.done, photos: job.photos, paid: job.paid, paidDate: job.paidDate }, (cur, p) => ({ ...cur, ...p }));
  const [sheet, setSheet] = useState(false);
  const [editDate, setEditDate] = useState(false);
  const [draftDate, setDraftDate] = useState("");
  const [error, setError] = useState("");
  const stage = (x: State) => stageOf({ done: x.done, shootDate: job.date, photos: x.photos, paid: x.paid }, today);

  function tap(change: Partial<State>, call: () => Promise<{ error?: string; undo?: Undo }>, message: string) {
    const after = stage({ ...s, ...change });
    const moved = after !== stage(s) ? ` Moved to ${STAGE_LABEL[after]}.` : "";
    start(async () => {
      patch(change);
      const r = await call().catch((): { error: string; undo?: Undo } => ({ error: FAILED }));
      if (r.error) toast({ message: r.error, tone: "bad" });
      else toast({ message: message + moved, undo: r.undo });
    });
  }

  const tapDone = () => tap({ done: !s.done }, async () => {
    const r = await setDone(job.id, !s.done);
    return { error: r.error, undo: r.prev && (() => must(setDone(job.id, r.prev!.done, r.prev!.doneAt))) };
  }, s.done ? "Marked not done." : "Marked done.");

  const tapPhotos = () => tap({ photos: !s.photos }, async () => {
    const r = await setPhotos(job.id, !s.photos);
    return { error: r.error, undo: r.prev === undefined ? undefined : () => must(setPhotos(job.id, r.prev!)) };
  }, s.photos ? "Marked photos not given." : "Marked photos given.");

  const paidCall = (paid: boolean, date?: string) => async () => {
    const r = await setPaid(job.id, paid, date);
    const { prev, payment } = r;
    return {
      error: r.error,
      undo: payment ? () => must(undoInvoicePayment(job.id, payment.docId, payment.paymentId))
        : prev ? () => must(setPaid(job.id, prev.paid, prev.paidDate)) : undefined,
    };
  };
  const tapPaid = () => tap(
    s.paid ? { paid: false, paidDate: null } : { paid: true, paidDate: today }, paidCall(!s.paid),
    job.linked ? `Payment recorded on ${job.invoice?.number ?? "the invoice"}.` : s.paid ? "Marked unpaid." : "Marked paid.");

  // A job settled through its invoice (or with two unpaid ones) is changed on the invoice, not from here.
  const onInvoice = job.linked && !!job.invoice && (s.paid || job.openCount !== 1);
  const needsSend = job.step && (job.step.kind === "send" || job.step.kind === "chase") ? job.step : null;
  const sendKey = `${prefix}g${job.id}`;

  const create = () => start(async () => {
    setError("");
    const r = await createInvoiceAction(job.id).catch(() => ({ error: "Couldn't create the invoice. Check your connection and try again." }));
    if (r.error) setError(r.error);
  });

  // Before the shoot day a list card leads with getting there and saying hello; the job's own page always shows everything.
  const before = fold && !job.done && !!job.date && job.date > today;
  const keepPhone = () => { saveGigPhoneAction(job.id).catch(() => {}); };
  // Send / Chase are links out to WhatsApp; the number form next to them is left alone.
  const onSend = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a[target="_blank"]')) keepPhone(); };

  const viewLink = (where: string, c: string) => job.invoice && (
    <Link href={`/invoices/${job.invoice.id}`} className={c} data-testid={`${where}gig-view-invoice`}>View invoice {job.invoice.number}</Link>
  );

  const body = (
    <div className="grid gap-2 min-w-0" onClick={onSend}>
      <div className={inline ? "flex gap-2" : "grid grid-cols-2 gap-2"} role="group" aria-label={`Update ${job.name}`}>
        <button type="button" className={cls(s.done)} aria-pressed={s.done} disabled={pending} onClick={tapDone} data-testid={`${prefix}gig-done-${job.id}`}><Mark on={s.done} />Done</button>
        <button type="button" className={cls(s.photos)} aria-pressed={s.photos} disabled={pending} onClick={tapPhotos} data-testid={`${prefix}gig-photos-${job.id}`}><Mark on={s.photos} />Photos given</button>
        {onInvoice ? (
          <Link href={`/invoices/${job.invoice!.id}`} className={`${cls(s.paid)} ${job.invoice && !inline ? "col-span-2" : ""}`} data-testid={`${prefix}gig-paid-${job.id}`}
            aria-label={`${s.paid ? "Paid" : "Unpaid"}. Open invoice ${job.invoice!.number}`}><Mark on={s.paid} />Paid</Link>
        ) : (
          <button type="button" className={`${cls(s.paid)} ${job.invoice && !inline ? "col-span-2" : ""}`} aria-pressed={s.paid} disabled={pending} onClick={tapPaid} data-testid={`${prefix}gig-paid-${job.id}`}><Mark on={s.paid} />Paid</button>
        )}
        {!job.invoice && (job.canInvoice ? (
          <button type="button" className={cls(false)} onClick={() => { setError(""); setSheet(true); }} data-testid={`${prefix}gig-create-invoice`}>Invoice</button>
        ) : (
          <Link href={`/gigs/${job.id}/edit`} className={cls(false)} data-testid={`${prefix}gig-invoice-needs-client`}>Add who hired you</Link>
        ))}
        {job.invoice && inline && viewLink(prefix, `${base} border-line whitespace-nowrap`)}
      </div>

      {s.paid && !inline && (
        <div className="text-sm text-muted">
          {job.linked ? (s.paidDate && <span>Paid {shortDate(s.paidDate)}</span>) : editDate ? (
            <label className="grid gap-1"><span className="label">Paid date</span>
              <input type="date" autoFocus className="input" value={draftDate} max={today} data-testid={`${prefix}gig-paiddate-${job.id}`}
                onBlur={() => setEditDate(false)}
                onChange={(e) => {
                  const d = e.target.value;
                  setDraftDate(d);
                  if (d >= "2000-01-01" && d <= today && d !== s.paidDate) tap({ paidDate: d }, paidCall(true, d), "Paid date changed.");
                }} />
            </label>
          ) : (
            <button type="button" className="min-h-11 underline underline-offset-4" data-testid={`${prefix}gig-paiddate-${job.id}-edit`}
              onClick={() => { setDraftDate(s.paidDate ?? ""); setEditDate(true); }}>
              {s.paidDate ? `Paid ${shortDate(s.paidDate)}` : "Paid, add the date"}
            </button>
          )}
        </div>
      )}

      {job.invoice && !inline && (
        <div className="flex flex-wrap items-start gap-2" data-testid={`${prefix}gig-invoice`}>
          {viewLink(prefix, `${base} border-line grow`)}
          {needsSend && (needsSend.waHref ? (
            <div className="grow"><NextStepButton step={needsSend} jobKey={sendKey} quiet /></div>
          ) : (
            <button type="button" className={`${base} border-line grow`} onClick={() => setSheet(true)} data-testid={`next-${sendKey}`}>{needsSend.label}</button>
          ))}
        </div>
      )}

      {sheet && (
        <FormSheet title={job.invoice ? `Invoice ${job.invoice.number}` : "New invoice"} onClose={() => setSheet(false)} testid="invoice-sheet">
          {job.invoice ? (
            <div className="grid gap-3">
              <p role="status">{job.invoice.number} · {job.invoice.status} · {rm(job.invoice.total)}</p>
              {needsSend && <NextStepButton step={needsSend} jobKey={`sheet-g${job.id}`} />}
              {needsSend?.kind === "send" && job.paid && <p className="text-sm text-muted">This job is marked paid. Once the invoice is sent, record that payment on the invoice too.</p>}
              {viewLink("sheet-", "btn btn-ghost")}
            </div>
          ) : (
            <div className="grid gap-4">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted">To</dt><dd className="break-words">{job.client}</dd>
                <dt className="text-muted">Shoot date</dt><dd>{job.date ? dayLabel(job.date, today) : "No date"}</dd>
                <dt className="text-muted">Venue</dt><dd className="break-words">{job.location || "Not set"}</dd>
              </dl>
              <ul className="list-none m-0 p-0 border-y border-line divide-y divide-line" data-testid="invoice-lines">
                {job.lines.map((l, i) => <li key={i} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{l.description}</span><span className="shrink-0 tabular-nums">{rm(l.amount)}</span></li>)}
              </ul>
              <p className="flex justify-between gap-3 font-semibold"><span>Total</span><span className="tabular-nums" data-testid="invoice-total">{rm(job.total)}</span></p>
              {error && <p role="alert" className="text-sm text-badtext" data-testid="invoice-error">{error}</p>}
              <button type="button" className="btn" disabled={pending} onClick={create} data-testid="invoice-create">{pending ? "Creating…" : "Create invoice"}</button>
              <p className="text-xs text-muted">Creates a draft. Nothing is sent until you send it.</p>
            </div>
          )}
        </FormSheet>
      )}
    </div>
  );
  if (!before) return body;
  const directions = job.location.trim();
  return (
    <div className="grid gap-2 min-w-0">
      {(directions || job.reach) && (
        <div className="flex gap-2">
          {directions && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directions)}`} target="_blank" rel="noopener"
              className={`${base} border-line grow basis-0`} data-testid={`${prefix}gig-directions-${job.id}`}>Directions</a>
          )}
          {job.reach && (
            <a href={job.reach.href} {...(job.reach.kind === "whatsapp" && { target: "_blank", rel: "noopener", onClick: keepPhone })}
              className={`${base} border-line grow basis-0`} data-testid={`${prefix}gig-message-${job.id}`}>{job.reach.kind === "whatsapp" ? "Message" : "Call"}</a>
          )}
        </div>
      )}
      <details className="group">
        <summary className="min-h-11 inline-flex items-center gap-2 cursor-pointer text-sm text-muted list-none [&::-webkit-details-marker]:hidden" data-testid={`${prefix}gig-update-${job.id}`}>Update job <span aria-hidden="true" className="group-open:rotate-90">&rsaquo;</span></summary>
        <div className="pt-2">{body}</div>
      </details>
    </div>
  );
}
