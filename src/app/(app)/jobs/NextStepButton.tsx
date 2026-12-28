"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markSentAction, payInFullAction } from "../invoices/actions";
import { markRemindedAction } from "../reminders/actions";
import { saveClientPhoneAction } from "./actions";
import type { NextStep } from "@/lib/nextstep";

/** The single "do this next" button on a job row. Send / Chase open WhatsApp with the message ready; a missing phone is asked for right here. */
export function NextStepButton({ step, jobKey, quiet = false }: { step: NextStep; jobKey: string; quiet?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const tid = `next-${jobKey}`;
  const btn = `btn ${quiet ? "btn-ghost " : ""}w-full min-h-11`;

  if (step.kind === "create") return <Link href={step.href!} className={btn} data-testid={tid}>{step.label}</Link>;

  if (step.kind === "paid")
    return (
      <button className={`${btn.replace("btn ", "btn btn-ghost ")}`} disabled={pending} data-testid={tid}
        onClick={() => start(async () => { await payInFullAction(step.docId!); router.refresh(); })}>
        {pending ? "Saving…" : step.label}
      </button>
    );

  if (step.waHref)
    return (
      <a href={step.waHref} target="_blank" rel="noopener" className={btn} data-testid={tid}
        onClick={() => {
          (step.kind === "send" ? markSentAction(step.docId!) : markRemindedAction(step.docId!, null)).then(() => router.refresh()).catch(() => {});
        }}>
        {step.kind === "send" ? "Send on WhatsApp" : step.label}
      </a>
    );

  // No usable phone number: ask for it here, only now that sending needs it.
  if (!step.clientId) return <Link href={`/invoices/${step.docId}`} className={btn} data-testid={tid}>{step.label}</Link>;
  return (
    <form className="grid gap-1" data-testid={`${tid}-phone`}
      onSubmit={(e) => { e.preventDefault(); setErr(""); start(async () => { const r = await saveClientPhoneAction(step.clientId!, phone); if (r.error) setErr(r.error); else router.refresh(); }); }}>
      <label className="label" htmlFor={`ph-${jobKey}`}>Mobile number for {step.clientName || "this client"} (to send on WhatsApp)</label>
      <div className="flex gap-2">
        <input id={`ph-${jobKey}`} className="input min-w-0 grow" inputMode="tel" placeholder="012-345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid={`${tid}-phone-input`} />
        <button className="btn min-h-11 shrink-0 whitespace-nowrap" disabled={pending} data-testid={`${tid}-phone-save`}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {err && <p role="alert" className="text-bad text-sm" data-testid={`${tid}-phone-error`}>{err}</p>}
    </form>
  );
}
