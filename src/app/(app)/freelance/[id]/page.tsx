import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { SplitView } from "@/components/ui/SplitView";
import { readQuery, type ListQuery } from "@/lib/freelance";
import { FreelanceList } from "../FreelanceList";
import { GigDetail } from "../GigDetail";
import { loadJobs } from "../data";

export default async function FreelanceJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ListQuery> }) {
  await requireSession();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const sp = await searchParams;
  const { jobs, today } = await loadJobs();
  const job = jobs.find((j) => j.id === Number(id));
  if (!job) notFound();
  // The list opens on the tab the address names, else on this job's own tab, so the selected row is in it.
  const q = readQuery(sp);
  const listSp: ListQuery = { ...sp, view: undefined, tab: sp.tab ?? (q.filtered ? undefined : job.stage) };
  return (
    <SplitView picked list={<FreelanceList sp={listSp} currentId={job.id} titleAs="p" />}
      detail={
        <div className="grid gap-3">
          <Link href={q.href({ view: "" })} className="xl:hidden text-sm text-amber underline min-h-11 inline-flex items-center w-fit" data-testid="freelance-back">Freelance</Link>
          <GigDetail job={job} today={today} titleAs="h1" />
        </div>
      } />
  );
}
