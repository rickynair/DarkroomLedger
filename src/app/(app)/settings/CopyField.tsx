"use client";
import { useState } from "react";

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={value} aria-label="Enquiry form link" className="input" onFocus={(e) => e.currentTarget.select()} data-testid="enquiry-link" />
      <button type="button" className="btn btn-ghost shrink-0" data-testid="enquiry-copy"
        onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field is selectable as a fallback */ } }}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
