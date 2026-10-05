import { query } from "@/lib/db";
import { rm, round2 } from "@/lib/money";
import { marginPct } from "@/lib/earnings";

/** What this booking has brought in versus what it has cost: a small, plain card. */
export default async function BookingProfit({ bookingId, invoiced, received }: { bookingId: number; invoiced: number; received: number }) {
  const [c] = await query<{ total: string; paid: string; expenses: string }>(
    `select coalesce((select sum(amount) from booking_costs where booking_id = $1), 0)::text total,
            coalesce((select sum(amount) from booking_costs where booking_id = $1 and paid), 0)::text paid,
            coalesce((select sum(amount) from expenses where booking_id = $1), 0)::text expenses`,
    [bookingId],
  );
  const costsTotal = Number(c.total), costsPaid = Number(c.paid), exp = Number(c.expenses);
  const toPay = round2(costsTotal - costsPaid);
  const soFar = round2(received - costsPaid - exp);
  const expected = round2(invoiced - costsTotal - exp);
  const margin = marginPct(expected, invoiced);
  return (
    <section className="card grid gap-3" aria-label="Booking profit" data-testid="booking-profit">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Profit on this booking</h2>
        <span className={`text-lg font-bold ${soFar < 0 ? "text-badtext" : ""}`} data-testid="booking-profit-sofar">{rm(soFar)}</span>
      </div>
      <p className="text-xs text-muted -mt-2">So far: received minus costs paid.</p>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 m-0">
        <Row k="Invoiced" v={rm(invoiced)} testid="booking-profit-invoiced" />
        <Row k="Received" v={rm(received)} testid="booking-profit-received" />
        <Row k="Costs paid" v={rm(costsPaid)} testid="booking-profit-costs-paid" />
        <Row k="Costs still to pay" v={rm(toPay)} testid="booking-profit-costs-topay" />
        {exp > 0 && <Row k="Expenses for this booking" v={rm(exp)} testid="booking-profit-expenses" />}
        <Row k={`Expected profit${margin == null ? "" : ` (${margin}%)`}`} v={rm(expected)} testid="booking-profit-expected" />
      </dl>
    </section>
  );
}
const Row = ({ k, v, testid }: { k: string; v: string; testid: string }) => (
  <div><dt className="text-muted text-xs">{k}</dt><dd className="font-semibold m-0" data-testid={testid}>{v}</dd></div>
);
