"use client";
import { useEffect, useRef } from "react";

const WIDE = "(min-width: 1280px)";

/** "Needs you (3)": one collapsed row below xl, an open column at xl. One copy of the list in the page. */
export function NeedsPanel({ count, children }: { count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const sync = () => { if (ref.current) ref.current.open = mq.matches; };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return (
    <details ref={ref} className="group grid">
      <summary onClick={(e) => { if (window.matchMedia(WIDE).matches) e.preventDefault(); }}
        className="min-h-14 px-4 flex items-center gap-2 rounded-[1.15rem] bg-surface border border-line cursor-pointer xl:cursor-default list-none [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-semibold grow">Needs you ({count})</h2>
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90 xl:hidden">&rsaquo;</span>
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}
