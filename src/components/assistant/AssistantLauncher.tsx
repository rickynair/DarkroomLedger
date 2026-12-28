"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Spark } from "./Spark";

const EVENT = "assistant:open";
// The panel's code (and its server actions) is only fetched the first time it is opened.
const AssistantPanel = dynamic(() => import("./AssistantPanel"), { ssr: false });

export function AssistantHeaderButton() {
  return (
    <button type="button" data-testid="assistant-open" aria-label="Ask Darkroom" onClick={() => window.dispatchEvent(new Event(EVENT))}
      className="min-h-11 min-w-11 px-2 inline-flex items-center justify-center gap-1.5 rounded-lg text-sm text-muted hover:text-fg hover:bg-surface2"><Spark /><span className="hidden md:inline">Ask</span></button>
  );
}

export function AssistantLauncher({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // stays mounted after closing, so the conversation is kept
  useEffect(() => {
    const h = () => { setUsed(true); setOpen(true); };
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
  return used ? <AssistantPanel enabled={enabled} open={open} setOpen={setOpen} /> : null;
}
