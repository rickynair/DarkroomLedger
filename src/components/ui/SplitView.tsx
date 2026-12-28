"use client";
import { useEffect, useRef } from "react";

/** List + detail. Wide (1280px+): side by side, each scrolling on its own. Narrower: one of them.
 *  `picked` = the URL names a job, so narrow screens show the detail; otherwise they show the list
 *  (the detail is then a wide-only preview of the first job). Mark the selected row with aria-current="true". */
export function SplitView({ list, detail, picked }: { list: React.ReactNode; detail: React.ReactNode | null; picked: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current, row = box?.querySelector<HTMLElement>("[aria-current='true']");
    if (!box || !row || box.scrollHeight <= box.clientHeight) return;
    const b = box.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - b.height / 3;
  }, [list]);
  const pane = "min-w-0 xl:sticky xl:top-[4.75rem] xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto";
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] items-start">
      <div ref={ref} className={`${pane} ${picked ? "hidden xl:block" : ""}`} data-testid="split-list">{list}</div>
      <div className={`${pane} ${picked ? "" : "hidden xl:block"}`} data-testid="split-detail">{detail}</div>
    </div>
  );
}
