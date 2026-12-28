"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { parseMessage } from "@/lib/parsemsg";
import { newJobHref } from "@/lib/section";

/** Paste a WhatsApp message; the form below fills in what could be read (date, time, place, amount, phone). Parsed here in the browser: no AI, no cost. */
export function PasteBox({ kind, today, cal }: { kind: "own" | "freelance"; today: string; cal?: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const go = () => {
    const p = parseMessage(text, today);
    const found = [p.date, p.startTime, p.location, p.amount, p.phone].filter(Boolean).length;
    if (!found) { setMsg("Couldn't find a date, place or amount in that message. You can still fill the form by hand."); return; }
    const q = new URLSearchParams({ pm: JSON.stringify(p) });
    router.push(`${newJobHref(kind)}?${q}${cal ?? ""}`);
  };
  return (
    <details className="card" data-testid="paste-box">
      <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Paste a WhatsApp message</summary>
      <div className="grid gap-2 mt-2">
        <label className="label" htmlFor="paste-text">Paste the client&apos;s message here</label>
        <textarea id="paste-text" className="input min-h-28" value={text} onChange={(e) => setText(e.target.value)} data-testid="paste-text" />
        <button type="button" className="btn w-fit min-h-11" onClick={go} data-testid="paste-fill">Fill the form</button>
        {msg && <p role="status" className="text-sm text-muted" data-testid="paste-msg">{msg}</p>}
      </div>
    </details>
  );
}
