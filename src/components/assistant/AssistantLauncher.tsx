"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { askAction, cancelAction, confirmAction, draftEditAction } from "@/app/(app)/assistant/actions";
import type { ProposalSummary } from "@/lib/assistant/proposals";
import { ProposalBody } from "./ProposalCard";

type CardState = { proposalId: string; summary: ProposalSummary; status: "pending" | "done" | "cancelled"; message?: string; links?: { label: string; href: string }[] };
type Msg = { role: "user" | "assistant"; text: string; hist?: string; card?: CardState };

const CHIPS = ["Invoice a client for a package", "Record a payment", "What's outstanding this month?"];
const EVENT = "assistant:open";

function subscribeWide(cb: () => void) { const m = window.matchMedia("(min-width: 1024px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia("(min-width: 1024px)").matches, () => false);

type SR = { lang: string; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void };
const srCtor = (): (new () => SR) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const subscribeNone = () => () => {};
const useMicSupported = () => useSyncExternalStore(subscribeNone, () => !!srCtor(), () => false);

const iconCls = "inline-block";
const Spark = () => (
  <svg className={iconCls} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></svg>
);

export function AssistantHeaderButton() {
  const wide = useWide();
  if (!wide) return null;
  return (
    <button type="button" data-testid="assistant-open" onClick={() => window.dispatchEvent(new Event(EVENT))}
      className="btn btn-ghost !min-h-10 !px-3 text-sm"><Spark /> Ask</button>
  );
}

export function AssistantLauncher({ enabled }: { enabled: boolean }) {
  const wide = useWide();
  const mic = useMicSupported();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [listening, setListening] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recog = useRef<SR | null>(null);

  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [msgs, pending]);

  function send(text = input) {
    const t = text.trim();
    if (!t || pending) return;
    setError("");
    setInput("");
    const history = msgs.map((m) => ({ role: m.role, text: m.hist ?? m.text }));
    setMsgs((c) => [...c, { role: "user", text: t }]);
    start(async () => {
      try {
        const r = await askAction(history, t);
        if (r.type === "error") setError(r.error);
        else if (r.type === "text") setMsgs((c) => [...c, { role: "assistant", text: r.text }]);
        else setMsgs((c) => [...c, { role: "assistant", text: r.text, hist: r.historyText, card: { proposalId: r.proposalId, summary: r.summary, status: "pending" } }]);
      } catch {
        setError("Ask Darkroom couldn't be reached. Check your connection and try again.");
      }
    });
  }

  function patchCard(id: string, p: Partial<CardState>) {
    setMsgs((c) => c.map((m) => (m.card?.proposalId === id ? { ...m, card: { ...m.card, ...p } } : m)));
  }
  function run(id: string, kind: "confirm" | "draft" | "cancel") {
    setError("");
    start(async () => {
      try {
        if (kind === "cancel") { await cancelAction(id); patchCard(id, { status: "cancelled" }); return; }
        const r = await (kind === "draft" ? draftEditAction(id) : confirmAction(id));
        if (!r.ok) { setError(r.error); return; }
        patchCard(id, { status: "done", message: r.message, links: r.links });
        router.refresh();
        if (kind === "draft" && r.editHref) { setOpen(false); router.push(r.editHref); }
      } catch {
        setError("Something went wrong. Nothing was saved. Please try again.");
      }
    });
  }

  function toggleMic() {
    if (listening) { recog.current?.stop(); return; }
    const C = srCtor();
    if (!C) return;
    const r = new C();
    r.lang = "en-MY"; r.interimResults = false;
    r.onresult = (e) => { const t = Array.from(e.results).map((x) => x[0].transcript).join(" "); setInput((v) => (v ? v + " " : "") + t); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r; setListening(true); r.start();
  }

  return (
    <>
      {!wide && (
        <button type="button" data-testid="assistant-open" onClick={() => setOpen(true)} aria-label="Ask Darkroom"
          className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 min-h-12 px-4 rounded-full bg-accent text-white font-semibold shadow-lg flex items-center gap-2">
          <Spark /> Ask
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-40" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <button type="button" tabIndex={-1} aria-label="Close assistant" className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="Ask Darkroom" data-testid="assistant-panel"
            className="absolute bottom-0 inset-x-0 max-h-[90dvh] h-[90dvh] bg-surface border-t border-line rounded-t-2xl flex flex-col lg:inset-y-0 lg:right-0 lg:left-auto lg:bottom-auto lg:w-[28rem] lg:h-auto lg:max-h-none lg:rounded-none lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between px-4 h-14 border-b border-line shrink-0">
              <h2 className="font-semibold flex items-center gap-2"><Spark /> Ask Darkroom</h2>
              <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-3 text-sm text-muted" data-testid="assistant-close">Close</button>
            </div>

            {!enabled ? (
              <p className="p-4 text-sm text-muted" data-testid="assistant-unconfigured">Ask Darkroom isn&apos;t set up yet.</p>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto px-4 py-3 grid gap-3 content-start" aria-live="polite">
                  {msgs.length === 0 && (
                    <div className="grid gap-2">
                      <p className="text-sm text-muted">Tell me what you need in plain words. I&apos;ll prepare it for you to review. Nothing is saved until you confirm.</p>
                      <div className="flex flex-wrap gap-2">
                        {CHIPS.map((c) => (
                          <button key={c} type="button" data-testid="assistant-chip" onClick={() => { setInput(c); box.current?.focus(); }}
                            className="min-h-11 px-3 rounded-full border border-line bg-surface2 text-sm text-left">{c}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  {msgs.map((m, n) => (
                    <div key={n} className={m.role === "user" ? "justify-self-end max-w-[85%]" : "max-w-full"} data-testid={`assistant-msg-${n}`}>
                      {(m.role === "user" || m.text) && (
                        <p className={`text-sm whitespace-pre-wrap break-words rounded-xl px-3 py-2 ${m.role === "user" ? "bg-accent/20" : "bg-surface2"}`}>{m.text}</p>
                      )}
                      {m.card && (
                        <div className="card mt-2 grid gap-3" data-testid="assistant-card">
                          <ProposalBody s={m.card.summary} />
                          {m.card.status === "pending" && (
                            <div className="grid gap-2 sm:grid-cols-2">
                              <button type="button" disabled={pending} data-testid="assistant-confirm" onClick={() => run(m.card!.proposalId, "confirm")} className="btn">
                                {m.card.summary.kind === "document" ? "Confirm (save draft)" : "Confirm"}
                              </button>
                              {m.card.summary.kind === "document" && (
                                <button type="button" disabled={pending} data-testid="assistant-draft-edit" onClick={() => run(m.card!.proposalId, "draft")} className="btn btn-ghost">Save as draft &amp; edit</button>
                              )}
                              <button type="button" disabled={pending} data-testid="assistant-cancel" onClick={() => run(m.card!.proposalId, "cancel")} className="btn btn-ghost sm:col-span-2">Cancel</button>
                            </div>
                          )}
                          {m.card.status === "done" && (
                            <div className="text-sm grid gap-2" data-testid="assistant-done">
                              <p className="text-ok">{m.card.message}</p>
                              <div className="flex flex-wrap gap-2">{m.card.links?.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="btn btn-ghost">{l.label}</Link>)}</div>
                            </div>
                          )}
                          {m.card.status === "cancelled" && <p className="text-sm text-muted">Cancelled. Nothing was saved.</p>}
                        </div>
                      )}
                    </div>
                  ))}
                  {pending && <p className="text-sm text-muted" data-testid="assistant-working" role="status">Working on it…</p>}
                  {error && <p role="alert" data-testid="assistant-error" className="text-bad text-sm">{error}</p>}
                  <div ref={endRef} />
                </div>
                <form className="border-t border-line p-3 grid gap-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
                  onSubmit={(e) => { e.preventDefault(); send(); }}>
                  <label htmlFor="assistant-input" className="sr-only">Your request</label>
                  <textarea id="assistant-input" ref={box} data-testid="assistant-input" rows={2} maxLength={1000} className="textarea"
                    placeholder="e.g. Invoice Arun & Priya for the Gold wedding package on 12 Dec" value={input} onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
                  <div className="flex gap-2">
                    {mic && (
                      <button type="button" data-testid="assistant-mic" onClick={toggleMic} aria-pressed={listening} aria-label={listening ? "Stop dictation" : "Dictate"}
                        className={`btn btn-ghost ${listening ? "!border-accent !text-accent" : ""}`}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4" /></svg>
                      </button>
                    )}
                    <button type="submit" disabled={pending || !input.trim()} data-testid="assistant-send" className="btn flex-1">{pending ? "Working…" : "Send"}</button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
