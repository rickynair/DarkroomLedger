import { query } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { AccountantExports } from "./AccountantExports";

/** "For your accountant": yearly CSVs for invoices, payments, expenses and a month-by-month summary. */
export async function AccountantCard() {
  const now = Number(todayKL().slice(0, 4));
  const r = await query<{ y: number | null }>(
    `select least(
       (select min(extract(year from issue_date)) from documents),
       (select min(extract(year from paid_date)) from payments),
       (select min(extract(year from spent_date)) from expenses))::int y`,
  );
  const first = Math.min(now - 1, Math.max(2000, r[0]?.y ?? now));
  const years = Array.from({ length: now - first + 1 }, (_, i) => now - i);
  return (
    <section className="card grid gap-3" aria-labelledby="set-accountant" id="accountant">
      <h2 id="set-accountant" className="font-semibold">For your accountant</h2>
      <p className="text-sm text-muted">Spreadsheets (CSV) for one calendar year. They open in Excel or Numbers.</p>
      <AccountantExports years={years} />
    </section>
  );
}
