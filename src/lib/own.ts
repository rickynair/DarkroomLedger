import type { BookingListRow, BookingStatus } from "./bookings";
import type { DocumentListRow } from "./documents";
import { bookingJobStatus, type JobStatus } from "./jobs";
import { jobNextStep, type NextStep } from "./nextstep";
import type { MsgBiz } from "./whatsapp";

/** Own jobs: the pure rules behind the list and the job page. */

export const STAGE_TABS = ["upcoming", "progress", "done"] as const;
export type Stage = (typeof STAGE_TABS)[number];
export const STAGE_LABELS: Record<Stage, string> = { upcoming: "Upcoming", progress: "In progress", done: "Done" };

type StageInput = { status: BookingStatus; invoiced: number; balance: number; nextEventDate: string | null };
type StepInput = StageInput & { id: number; paid: number };

/** Which tab a job sits in. `nextEventDate` is the next shoot date, or the last one when all are past. */
export function jobStage(b: StageInput, today: string): Stage {
  if (b.status === "closed" || b.status === "cancelled") return "done";
  if (b.status === "delivered" && b.invoiced > 0 && b.balance <= 0) return "done";
  if (b.status === "enquiry") return "upcoming";
  if (b.status === "confirmed" && (!b.nextEventDate || b.nextEventDate >= today)) return "upcoming";
  return "progress";
}

/** Upcoming: enquiries to follow up first, then soonest. In progress: oldest shoot first. Done: newest first. Undated last. */
export function sortStage<T extends Pick<BookingListRow, "nextEventDate" | "followUpDue" | "id">>(rows: T[], stage: Stage): T[] {
  const dir = stage === "done" ? -1 : 1;
  return [...rows].sort((a, b) =>
    (stage === "upcoming" ? Number(b.followUpDue) - Number(a.followUpDue) : 0)
    || Number(!a.nextEventDate) - Number(!b.nextEventDate)
    || dir * (a.nextEventDate ?? "").localeCompare(b.nextEventDate ?? "")
    || dir * (a.id - b.id));
}

/** The shoot date a job is filed under, from its event dates. */
export function nextDate(dates: (string | null)[], today: string): string | null {
  const d = dates.filter((x): x is string => !!x).sort();
  return d.find((x) => x >= today) ?? d[d.length - 1] ?? null;
}

export type OwnStep = NextStep | { kind: "quote"; label: string; href: string } | { kind: "delivered"; label: string };

/** The one next step for an own job: the shared invoice steps, plus "Create quote" (enquiry) and "Mark delivered" (paid, photos still owed). */
export function ownNextStep(
  job: StepInput, invoices: DocumentListRow[], ctx: { biz: MsgBiz; link: (docId: number) => string; today: string },
): OwnStep | null {
  if (job.status === "cancelled") return null;
  const status: JobStatus = bookingJobStatus(job, ctx.today);
  const step = jobNextStep({ kind: "own", id: job.id, status }, invoices, ctx);
  if (step) return step;
  if (job.status === "enquiry") return { kind: "quote", label: "Create quote", href: `/quotes/new?booking=${job.id}` };
  if (status === "Paid" && job.status !== "delivered" && job.status !== "closed" && jobStage(job, ctx.today) === "progress")
    return { kind: "delivered", label: "Mark delivered" };
  return null;
}
