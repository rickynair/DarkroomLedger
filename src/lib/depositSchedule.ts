/** Deposit-first defaults, set in Settings. percent 0 = off. (Pure helpers: safe to import from client components.) */
export type DepositDefaults = { percent: number; termsDays: number };

function plusDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type ScheduleStage = { label: string; amountType: "percent"; amountValue: string; dueDate: string };

/**
 * "Booking deposit" (percent, due on the issue date) + "Balance" (the rest, due on the earliest event date,
 * or issue date + terms days when there is no event). Empty when the deposit is off.
 */
export function depositSchedule(opts: { percent: number; termsDays: number; issueDate: string; eventDates: string[] }): ScheduleStage[] {
  const pct = Math.round(opts.percent);
  if (!(pct > 0)) return [];
  const deposit: ScheduleStage = { label: "Booking deposit", amountType: "percent", amountValue: String(Math.min(pct, 100)), dueDate: opts.issueDate };
  if (pct >= 100) return [deposit];
  const first = opts.eventDates.filter(Boolean).sort()[0];
  return [deposit, { label: "Balance", amountType: "percent", amountValue: String(100 - pct), dueDate: first || plusDays(opts.issueDate, opts.termsDays) }];
}

/** Next unpaid stage's date (the earliest one); the last stage's date once all are paid; null when nothing is dated. */
export function scheduleDueDate(stages: { dueDate: string | null; settled?: boolean }[]): string | null {
  const open = stages.filter((s) => !s.settled);
  if (open.length) return open.map((s) => s.dueDate).filter(Boolean).sort()[0] ?? null;
  return stages.map((s) => s.dueDate).filter(Boolean).pop() ?? null;
}

const DEPOSIT_PCT = [
  /(\d{1,3}(?:\.\d+)?)(\s*%\s*(?:(?:non-?refundable|booking|upfront|advance)\s+){0,2}(?:deposit|booking fee))/gi,
  /()((?:deposit|booking fee)(?:\s+(?:of|is)|\s*[:=])?\s*)(\d{1,3}(?:\.\d+)?)(?=\s*%)/gi,
];

/** The first deposit percentage written in the terms that differs from `percent`, or null. */
export function termsDepositMismatch(terms: string, percent: number): number | null {
  for (const [i, re] of DEPOSIT_PCT.entries())
    for (const m of terms.matchAll(re)) {
      const n = Number(i === 0 ? m[1] : m[3]);
      if (n !== percent) return n;
    }
  return null;
}

/** Changes only the deposit percentage numbers in the terms. */
export function setTermsDeposit(terms: string, percent: number): string {
  return terms
    .replace(DEPOSIT_PCT[0], (_m, _n, rest) => `${percent}${rest}`)
    .replace(DEPOSIT_PCT[1], (_m, _e, lead) => `${lead}${percent}`);
}
