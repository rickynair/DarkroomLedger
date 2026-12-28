"use client";
import { useState } from "react";

const TOP = 2;

/** "Needs you (3)". On a phone it shows the two most urgent with "Show all"; at xl it is an open column. One copy of the list in the page. */
export function NeedsPanel({ count, children }: { count: number; children: React.ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <div className="grid gap-2">
      <h2 className="text-base font-semibold px-1">Needs you ({count})</h2>
      <div id="needs-list" className={all ? undefined : "max-xl:[&_li:nth-child(n+3)]:hidden"}>{children}</div>
      {count > TOP && (
        <div className="grid xl:hidden">{/* the wrapper hides it: .btn sets its own display */}
          <button type="button" onClick={() => setAll(!all)} aria-expanded={all} aria-controls="needs-list" data-testid="needs-show-all"
            className="btn btn-ghost w-full">{all ? "Show fewer" : `Show all (${count})`}</button>
        </div>
      )}
    </div>
  );
}
