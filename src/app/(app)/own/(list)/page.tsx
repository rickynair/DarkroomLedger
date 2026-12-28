import { Suspense } from "react";
import { SplitView } from "@/components/ui/SplitView";
import { requireSession } from "@/lib/auth";
import { JobDetail } from "../_job/JobDetail";
import { loadOwnList, type OwnParams } from "../list-data";
import { OwnList } from "../OwnList";

export default async function OwnPage({ searchParams }: { searchParams: Promise<OwnParams> }) {
  await requireSession();
  const model = await loadOwnList(await searchParams);
  const first = model.rows[0];
  // The list shows at once; the wide-only preview follows.
  return <SplitView picked={false} list={<OwnList model={model} />} detail={first ? <Suspense><JobDetail key={first.id} id={first.id} preview /></Suspense> : null} />;
}
