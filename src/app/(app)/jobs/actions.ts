"use server";
import { requireSession } from "@/lib/auth";
import { jobsOnDate, type JobKind } from "@/lib/jobs";

export type Clash = { kind: JobKind; id: number; title: string; time: string };

/** Jobs already on a date (either kind), so the Add job form can warn about a clash before saving. */
export async function clashesOnDate(date: string, skip?: { kind: JobKind; id: number }): Promise<Clash[]> {
  await requireSession();
  return jobsOnDate(String(date), skip);
}
