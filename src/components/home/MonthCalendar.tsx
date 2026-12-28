"use client";
import Link from "next/link";
import { useState } from "react";
import type { MonthShoot } from "@/lib/home";
import { shortDate } from "@/lib/freelance";
import { JobKindDialog } from "./AddJob";
import { KindDot } from "./KindDot";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MARKS = 3;
const kindName = (k: MonthShoot["kind"]) => (k === "own" ? "Own" : "Freelance");
const dayName = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
const countText = (n: number) => (n === 0 ? "no shoots" : n === 1 ? "1 shoot" : `${n} shoots`);

/** Monday-first month grid. Below xl each day is one button with a mark per shoot; at xl the day cell also
 *  lists job titles as links. Picking a day lists its jobs under the grid. */
export function MonthCalendar({ ym, today, shoots }: { ym: string; today: string; shoots: MonthShoot[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDay = new Map<string, MonthShoot[]>();
  for (const s of shoots) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  const list = picked ? byDay.get(picked) ?? [] : [];

  return (
    <div className="grid gap-2 min-w-0" data-testid="home-calendar-month">
      <div className="grid grid-cols-7 text-center text-xs text-muted" aria-hidden="true">
        {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} />)}
        {Array.from({ length }, (_, i) => {
          const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
          const jobs = byDay.get(date) ?? [];
          const isToday = date === today;
          return (
            <div key={date} className="min-w-0 flex flex-col xl:border-t xl:border-line">
              <button type="button" aria-pressed={picked === date} aria-current={isToday ? "date" : undefined}
                aria-label={`${dayName(date)}, ${countText(jobs.length)}`} data-testid={`day-${date}`}
                onClick={() => setPicked(picked === date ? null : date)}
                className={`min-h-14 xl:min-h-11 w-full flex flex-col items-center justify-start gap-1 pt-1 rounded-lg transition-colors ${picked === date ? "bg-surface2 ring-1 ring-inset ring-line" : "hover:bg-surface2"}`}>
                <span className={`size-7 grid place-items-center rounded-full text-sm tabular-nums ${isToday ? "border-2 border-fg font-bold" : ""}`}>{i + 1}</span>
                {jobs.length > 0 && (
                  <span aria-hidden="true" className="flex items-center gap-px xl:hidden">
                    {jobs.slice(0, MARKS).map((s) => <KindDot key={`${s.kind}-${s.id}`} kind={s.kind} className="size-2" />)}
                    {jobs.length > MARKS && <span className="text-xs leading-none">+{jobs.length - MARKS}</span>}
                  </span>
                )}
              </button>
              {jobs.length > 0 && (
                <ul className="hidden xl:grid gap-0.5 list-none p-0 m-0 min-w-0">
                  {jobs.slice(0, MARKS).map((s) => (
                    <li key={`${s.kind}-${s.id}`} className="min-w-0">
                      <Link href={s.href} title={s.title} className="min-h-11 min-w-0 px-1 flex items-center gap-1 rounded-lg text-xs hover:bg-surface2">
                        <KindDot kind={s.kind} className="size-2" />
                        <span className="line-clamp-2 min-w-0 leading-tight">{s.title}</span>
                        <span className="sr-only">, {kindName(s.kind)}</span>
                      </Link>
                    </li>
                  ))}
                  {jobs.length > MARKS && (
                    <li><button type="button" onClick={() => setPicked(date)} className="min-h-11 w-full text-xs text-amber rounded-lg hover:bg-surface2">+{jobs.length - MARKS} more</button></li>
                  )}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {picked && (
          <div className="grid gap-1 border-t border-line pt-2 px-1" data-testid="home-day-list">
            <h3 className="text-sm font-semibold">{dayName(picked)}</h3>
            {list.length === 0 ? <p className="text-sm text-muted">No shoots</p> : (
              <ul className="grid list-none p-0 m-0 divide-y divide-line">
                {list.map((s) => (
                  <li key={`${s.kind}-${s.id}`}>
                    <Link href={s.href} className="min-h-11 py-1 flex items-center gap-3 rounded-lg hover:bg-surface2" data-testid={`day-job-${s.kind}-${s.id}`}>
                      <KindDot kind={s.kind} />
                      <span className="grid min-w-0">
                        <span className="font-semibold truncate">{s.title}</span>
                        <span className="text-xs text-muted truncate">{[s.time, s.who, kindName(s.kind)].filter(Boolean).join(" · ")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setAdding(true)} aria-haspopup="dialog" data-testid="day-add" className="btn btn-ghost w-full mt-1">Add job on {shortDate(picked)}</button>
          </div>
        )}
      </div>
      {adding && picked && <JobKindDialog query={{ date: picked }} onClose={() => setAdding(false)} />}
    </div>
  );
}
