import { SplitView } from "@/components/ui/SplitView";
import { requireSession } from "@/lib/auth";
import { JobDetail } from "../_job/JobDetail";
import { loadOwnList, type OwnParams } from "../list-data";
import { OwnList } from "../OwnList";

export default async function OwnPage({ searchParams }: { searchParams: Promise<OwnParams> }) {
  await requireSession();
  const model = await loadOwnList(await searchParams);
  const first = model.rows[0];
  return <SplitView picked={false} list={<OwnList model={model} />} detail={first ? <JobDetail key={first.id} id={first.id} preview /> : null} />;
}
