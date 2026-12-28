"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import type { Query } from "@/lib/section";
import { JobKindChoices } from "./JobKindChoices";

/** Native modal: focus is trapped, Esc closes it, and focus returns to what opened it. */
export function JobKindDialog({ onClose, query }: { onClose: () => void; query?: Query }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} aria-label="Add job" data-testid="newjob-dialog" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[1.15rem] bg-bg text-fg border border-line p-0 shadow-lg backdrop:bg-black/50">
      <div className="grid gap-2 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Add job</h2>
          <button type="button" onClick={close} aria-label="Close" data-testid="newjob-dialog-close" className="min-h-11 min-w-11 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-surface2"><Icon d="M6 6l12 12M18 6L6 18" /></button>
        </div>
        <JobKindChoices query={query} onPick={close} />
      </div>
    </dialog>
  );
}

/** A link to /jobs/new that, with JavaScript, asks the question in place instead. */
export function AddJobLink({ className, children, testid }: { className: string; children: React.ReactNode; testid: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Link href="/jobs/new" className={className} data-testid={testid} aria-haspopup="dialog"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // open in a new tab as usual
          e.preventDefault();
          setOpen(true);
        }}>{children}</Link>
      {open && <JobKindDialog onClose={() => setOpen(false)} />}
    </>
  );
}
