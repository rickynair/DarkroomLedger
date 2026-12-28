"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FormSheet } from "../ui/FormSheet";
import type { SearchGroup } from "@/lib/search";
import { searchAction } from "./actions";

type State = { q: string; groups: SearchGroup[]; failed?: boolean };

export default function SearchSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [res, setRes] = useState<State>({ q: "", groups: [] });
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const q = text.trim();
  const short = q.length < 2; // SEARCH_MIN, kept here so the server module stays out of the browser

  // After the dialog opens (it would otherwise focus its Close button).
  useEffect(() => { const t = setTimeout(() => input.current?.focus()); return () => clearTimeout(t); }, []);

  useEffect(() => {
    if (short) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const groups = await searchAction(q);
        if (!stale) setRes({ q, groups });
      } catch {
        if (!stale) setRes({ q, groups: [], failed: true });
      }
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [q, short, retry]);

  const done = !short && res.q === q;
  const hits = done ? res.groups.reduce((s, g) => s + g.hits.length, 0) : 0;
  const status = short ? "Type at least 2 characters." : !done ? "Searching…" : res.failed ? "Search did not work. Your records are safe."
    : hits === 0 ? "Nothing matches. Try a shorter word or a number." : `${hits} result${hits === 1 ? "" : "s"}`;

  /** Down and Up walk from the box through the results. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    const links = [...(list.current?.querySelectorAll("a") ?? [])];
    if (e.key === "Enter" && e.target === input.current) {
      e.preventDefault();
      if (done && res.groups[0]) { router.push(res.groups[0].hits[0].href); onClose(); }
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const at = links.indexOf(e.target as HTMLAnchorElement) + (e.key === "ArrowDown" ? 1 : -1);
    if (at < 0) input.current?.focus(); else links[Math.min(at, links.length - 1)]?.focus();
  };

  return (
    <FormSheet title="Search" onClose={onClose} testid="search-sheet">
      {/* Typing here is not unsaved work, so the sheet must not ask before closing. */}
      <div className="grid gap-3" onInput={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div>
          <label htmlFor="global-search" className="label">Name, title, place or number</label>
          <input ref={input} id="global-search" type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} autoComplete="off" className="input" data-testid="search-input" />
        </div>
        <p role="status" className="text-sm text-muted" data-testid="search-status">{status}</p>
        {done && res.failed && <button type="button" className="btn btn-ghost w-fit" onClick={() => { setRes({ q: "", groups: [] }); setRetry((n) => n + 1); }}>Try again</button>}
        <div ref={list} className="grid gap-4">
          {done && res.groups.map((g) => (
            <section key={g.key} className="grid gap-1" aria-label={g.label} data-testid={`search-group-${g.key}`}>
              <h3 className="text-sm font-semibold text-muted">{g.label}</h3>
              <ul className="list-none p-0 m-0 divide-y divide-line border-y border-line">
                {g.hits.map((h) => (
                  <li key={h.href}>
                    <Link href={h.href} prefetch={false} onClick={onClose} data-testid="search-hit" className="min-h-11 py-2 px-2 flex items-center justify-between gap-3 hover:bg-surface2">
                      <span className="grid min-w-0">
                        <span className="font-semibold break-words">{h.title}</span>
                        {h.sub && <span className="text-xs text-muted break-words">{h.sub}</span>}
                      </span>
                      {h.status && <span className="text-xs text-muted shrink-0" data-testid="search-hit-status">{h.status}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
              {g.more && <p className="text-xs text-muted">Showing the first 5. Type more to narrow it down.</p>}
            </section>
          ))}
        </div>
      </div>
    </FormSheet>
  );
}
