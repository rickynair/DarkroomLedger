"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "../icons";

/** A form over the page behind it: full screen on a phone, a panel from the right on wider screens.
 *  Native <dialog>, so focus is trapped, the page behind is inert and focus returns when it closes.
 *  `closeHref` = go there on close (route-driven sheets); `onClose` = the parent hides it. */
export function FormSheet({ title, closeHref, onClose, children, testid = "form-sheet" }: {
  title: string; closeHref?: string; onClose?: () => void; children: React.ReactNode; testid?: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const dirty = useRef(false);

  useEffect(() => {
    const d = ref.current!;
    const root = document.documentElement;
    const before = root.style.overflow;
    if (!d.open) d.showModal();
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; if (d.open) d.close(); };
  }, []);

  const leave = () => { if (closeHref) router.push(closeHref, { scroll: false }); else onClose?.(); };
  const close = () => {
    if (dirty.current && !confirm("Close without saving? What you typed will be lost.")) return;
    leave();
  };

  return (
    <dialog ref={ref} aria-label={title} data-testid={testid}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); close(); }}
      onClose={() => { if (ref.current && !ref.current.open) leave(); /* the browser may force-close on a repeated Esc */ }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      onInput={() => { dirty.current = true; }}
      className="sheet fixed inset-0 m-0 ml-auto h-dvh max-h-none w-full max-w-none md:max-w-lg bg-bg text-fg border-0 md:border-l border-line p-0 overflow-hidden">
      <div className="h-full flex flex-col">
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 min-h-14 border-b border-line bg-surface">
          <h2 className="text-base font-semibold min-w-0 truncate">{title}</h2>
          <button type="button" onClick={close} aria-label="Close" data-testid={`${testid}-close`} className="min-h-11 min-w-11 grid place-items-center rounded-lg text-muted hover:text-fg hover:bg-surface2"><Icon d="M6 6l12 12M18 6L6 18" /></button>
        </div>
        <div className="grow min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}
