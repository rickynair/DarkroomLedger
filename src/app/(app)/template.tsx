"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, ViewTransition } from "react";

// Routes that open as a sheet have their own slide; a page transition on top would cover it.
const isSheet = (path: string) => path.endsWith("/new");

/** Page transition for the content area only, plus the two bits of motion CSS can't work out by itself.
 *  A new pathname animates; a tab, filter or saved change (same pathname) is instant. */
export default function Template({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [shown, setShown] = useState(path);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(path));
    return () => cancelAnimationFrame(id);
  }, [path]);
  const box = useRef<HTMLDivElement>(null);

  // Scroll reveal is only for cards that first appear below the fold (see motion.css).
  useEffect(() => {
    const root = box.current!;
    const mark = () => {
      for (const card of root.querySelectorAll<HTMLElement>(".card:not([data-seen])")) {
        card.dataset.seen = "";
        if (card.closest("dialog, table") || card.matches(".sticky, .fixed, .absolute") || card.querySelector(".sticky, .fixed")) continue;
        if (card.getBoundingClientRect().top > window.innerHeight) card.dataset.reveal = "";
      }
    };
    mark();
    const seen = new MutationObserver(mark);
    seen.observe(root, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);

  // A tick draws only on the toggle that was just switched on, never on ones already on at load.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as Element).closest?.<HTMLElement>("button[aria-pressed='false']");
      if (!b) return;
      b.dataset.just = "";
      setTimeout(() => delete b.dataset.just, 1500);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const own = isSheet(path) ? "none" : "page";
  return (
    <ViewTransition enter={own} exit={own} update={shown !== path && !isSheet(shown) ? own : "none"} default="none">
      <div ref={box} className="min-w-0">{children}</div>
    </ViewTransition>
  );
}
