import Link from "next/link";
import { notFound } from "next/navigation";
import { SplitView } from "@/components/ui/SplitView";
import { requireSession } from "@/lib/auth";
import { getJob } from "../_job/data";
import { JobDetail } from "../_job/JobDetail";
import { listHref, loadOwnList, type OwnParams } from "../list-data";
import { OwnList } from "../OwnList";

export default async function OwnJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<OwnParams> }) {
  await requireSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [job, model] = await Promise.all([getJob(id), loadOwnList(sp, Number(id))]);
  if (!job) notFound();
  const back = listHref("/own", model.asked ? { tab: model.asked, ...model.keep } : model.keep);
  return (
    <SplitView picked
      list={<OwnList model={model} selectedId={job.id} heading="h2" />}
      detail={
        <div className="grid grid-cols-1 gap-2 min-w-0">
          <Link href={back} className="xl:hidden min-h-11 w-fit inline-flex items-center gap-1 text-sm text-muted" data-testid="own-back"><span aria-hidden="true">&lsaquo;</span> Own jobs</Link>
          <JobDetail key={job.id} id={job.id} cal={sp.cal} saved={sp.saved} />
        </div>
      } />
  );
}
