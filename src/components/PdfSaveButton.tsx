"use client";
import { useState } from "react";

/** Saves a PDF without leaving the page. Home-screen apps on phones ignore <a download>, so use the
 *  share sheet (Save to Files / Mail / WhatsApp) when the device supports it, else a normal download. */
export function PdfSaveButton({ src, filename, label = "Download", className = "btn", testid }: { src: string; filename: string; label?: string; className?: string; testid?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function save() {
    setState("busy");
    try {
      const res = await fetch(src, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const file = new File([blob], filename, { type: "application/pdf" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: filename });
          setState("done");
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") { setState("idle"); return; } // user closed the sheet
          // otherwise fall through to a normal download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <span className="relative inline-block">
      <button type="button" onClick={save} disabled={state === "busy"} className={className} data-testid={testid} data-src={src}>
        {state === "busy" ? "Preparing…" : label}
      </button>
      {state === "error" && <span role="alert" className="absolute right-0 top-full mt-1 whitespace-nowrap text-bad text-xs">Couldn&apos;t prepare the PDF. Please try again.</span>}
      {state === "done" && <span role="status" className="absolute right-0 top-full mt-1 whitespace-nowrap text-ok text-xs">Saved.</span>}
    </span>
  );
}
