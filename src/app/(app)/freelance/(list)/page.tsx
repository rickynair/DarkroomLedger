import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { SplitView } from "@/components/ui/SplitView";
import type { ListQuery } from "@/lib/freelance";
import { FreelanceList, listData } from "../FreelanceList";
import { GigDetail } from "../GigDetail";

export default async function FreelancePage({ searchParams }: { searchParams: Promise<ListQuery> }) {
  await requireSession();
  const sp = await searchParams;
  const { rows, today, query } = await listData(sp);
  // The table needs the full width, so the preview pane is left out in that view.
  if (query.view === "rows") return <FreelanceList sp={sp} />;
  return (
    <SplitView picked={false} list={<FreelanceList sp={sp} />}
      detail={rows[0] ? <Suspense><GigDetail job={rows[0]} today={today} titleAs="h2" /></Suspense> : null} />
  );
}
