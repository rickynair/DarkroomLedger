import type { BookingListRow } from "./bookings";
import { query } from "./db";

export type JobKind = "own" | "freelance";
/** One status label per job. "Cancelled" only appears for own bookings the owner cancelled. */
export type JobStatus = "Upcoming" | "To invoice" | "Awaiting payment" | "Paid" | "Cancelled";

export type JobRow = { kind: JobKind; id: number; status: JobStatus };

const done = (s: string) => ["delivered", "closed"].includes(s);

/** Own booking: Paid when everything invoiced is received; Upcoming while the shoot is ahead; To invoice when nothing is billed yet; else Awaiting payment. */
export function bookingJobStatus(b: Pick<BookingListRow, "status" | "invoiced" | "paid" | "balance" | "nextEventDate">, today: string): JobStatus {
  if (b.status === "cancelled") return "Cancelled";
  if (b.invoiced > 0 && b.balance <= 0) return "Paid";
  if (b.status === "enquiry" && b.invoiced <= 0) return "Upcoming"; // not a confirmed job yet, so nothing to invoice
  const ahead = !b.nextEventDate || b.nextEventDate >= today;
  if (ahead && !done(b.status)) return "Upcoming";
  if (b.invoiced <= 0) return "To invoice";
  return "Awaiting payment";
}

/** Jobs (either kind) already on a date, for the clash warning. `skip` leaves out the job being edited. */
export async function jobsOnDate(date: string, skip?: { kind: JobKind; id: number }): Promise<{ kind: JobKind; id: number; title: string; time: string }[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const [own, free] = await Promise.all([
    query<{ id: number; title: string; start_time: string | null }>(
      `select distinct on (b.id) b.id, b.title, e.start_time from booking_events e join bookings b on b.id = e.booking_id
       where e.event_date = $1 and b.status not in ('cancelled','closed') order by b.id, e.start_time nulls last`, [date]),
    query<{ id: number; name: string; start_time: string | null; shoot_time: string }>(
      "select id, name, start_time, shoot_time from freelance_gigs where shoot_date = $1", [date]),
  ]);
  return [
    ...own.filter((r) => !(skip?.kind === "own" && skip.id === r.id)).map((r) => ({ kind: "own" as const, id: r.id, title: r.title, time: (r.start_time ?? "").slice(0, 5) })),
    ...free.filter((r) => !(skip?.kind === "freelance" && skip.id === r.id)).map((r) => ({ kind: "freelance" as const, id: r.id, title: r.name, time: (r.start_time ?? "").slice(0, 5) || r.shoot_time })),
  ];
}
