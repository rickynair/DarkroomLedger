"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { clashesOnDate, type Clash } from "./actions";
import type { JobKind } from "@/lib/jobs";

/** "You already have a job on this date" — advisory only, never blocks saving (two jobs in a day is allowed). */
export function ClashWarning({ date, skip }: { date: string; skip?: { kind: JobKind; id: number } }) {
  const [found, setFound] = useState<{ date: string; rows: Clash[] }>({ date: "", rows: [] });
  const sid = skip ? `${skip.kind}:${skip.id}` : "";
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let live = true;
    clashesOnDate(date, skip).then((rows) => { if (live) setFound({ date, rows }); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, sid]);
  if (found.date !== date || found.rows.length === 0) return null;
  return (
    <div role="status" data-testid="clash-warning" className="mt-2 rounded-lg border border-amber bg-surface2 p-3 text-sm grid gap-1">
      <p className="font-semibold text-amber">Heads up: you already have {found.rows.length === 1 ? "a job" : `${found.rows.length} jobs`} on this date.</p>
      <ul className="list-none p-0 m-0 grid gap-0.5">
        {found.rows.map((r) => (
          <li key={`${r.kind}${r.id}`}>
            <Link href={r.kind === "own" ? `/own/${r.id}` : `/freelance/${r.id}`} className="underline min-h-11 inline-flex items-center" target="_blank">{r.title}</Link>
            <span className="text-muted"> · {r.kind === "own" ? "Own" : "Freelance"}{r.time ? ` · ${r.time}` : ""}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">You can still save. Two jobs in one day is allowed.</p>
    </div>
  );
}
