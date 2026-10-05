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
