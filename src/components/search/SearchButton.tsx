"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons";

// The sheet and its code are only fetched once somebody searches.
const SearchSheet = dynamic(() => import("./SearchSheet"), { ssr: false });

/** Header search button; `/` opens it too. */
export function SearchButton() {
  const path = usePathname();
  // Remembering where it was opened closes it on any navigation.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);

  const show = useCallback((from: Element | null) => {
    back.current = from instanceof HTMLElement && from !== document.body ? from : button.current;
    setOpenAt(path);
  }, [path]);
  // Focus after the dialog has gone: while it is open the page behind it cannot take focus.
  const close = useCallback(() => { setOpenAt(null); setTimeout(() => back.current?.focus()); }, []);

  useEffect(() => {
    // Same guards as the N shortcut: not on forms, not while typing, not over a dialog.
    if (/\/(new|edit|fix)$/.test(path)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog'], dialog[open], [data-section-editing]")) return;
      e.preventDefault();
      show(document.activeElement);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [path, show]);

  return (
    <>
      <button ref={button} type="button" aria-label="Find anything" aria-haspopup="dialog" aria-keyshortcuts="/" title="Find anything (/)" data-testid="search-open"
        onClick={() => show(button.current)}
        className="min-h-11 min-w-11 px-2 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg text-sm text-muted hover:text-fg hover:bg-surface2">
        <Icon d="M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4 4" size={20} />
        <span className="hidden md:inline">Find</span>
      </button>
      {openAt === path && <SearchSheet onClose={close} />}
    </>
  );
}
