"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { waLink } from "@/lib/whatsapp";
import { saveClientPhoneAction } from "../jobs/actions";
import { markSentAction } from "./actions";

/** A draft's main button: opens WhatsApp with the message ready and marks it sent. A missing number is asked for here. */
export function SendDraft({ docId, phone, text, clientId, clientName }: { docId: number; phone: string | null; text: string; clientId: number; clientName: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const href = waLink(phone, text);
  const sent = async () => {
    const r = await markSentAction(docId);
    if (r?.error) setErr(r.error);
    router.refresh();
  };
  const error = err && <p role="alert" className="text-bad text-sm" data-testid="doc-send-error">{err}</p>;

  if (href)
    return (
      <div className="grid gap-1">
        <a href={href} target="_blank" rel="noopener" className="btn w-full sm:w-auto sm:justify-self-start" data-testid="doc-send-wa" onClick={() => { start(sent); }}>
          Send on WhatsApp
        </a>
        {error}
      </div>
    );

  return (
    <form className="grid gap-1" data-testid="doc-send-phone"
      onSubmit={(e) => {
        e.preventDefault();
        setErr("");
        const url = waLink(typed, text);
        if (!url) return setErr("That doesn't look like a Malaysian mobile number (e.g. 012-345 6789).");
        const tab = window.open("", "_blank"); // opened on the tap, so it isn't blocked as a pop-up
        start(async () => {
          const r = await saveClientPhoneAction(clientId, typed);
          if (r.error) { tab?.close(); return setErr(r.error); }
          if (!tab) return router.refresh(); // blocked: the refreshed page shows the send button
          tab.opener = null;
          tab.location.href = url;
          await sent();
        });
      }}>
      <label className="label" htmlFor="doc-send-phone-input">Mobile number for {clientName || "this client"} (to send on WhatsApp)</label>
      {phone?.trim() && <p className="text-xs text-muted" data-testid="doc-send-replaces">The saved number, {phone.trim()}, can&apos;t receive WhatsApp. This one will replace it.</p>}
      <div className="flex gap-2">
        <input id="doc-send-phone-input" className="input min-w-0 grow" type="tel" placeholder="012-345 6789" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="doc-send-phone-input" />
        <button className="btn shrink-0 whitespace-nowrap" disabled={pending} data-testid="doc-send-wa">{pending ? "Sending…" : "Save and send"}</button>
      </div>
      {error}
    </form>
  );
}
