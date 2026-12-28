import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { newJobHref, withQuery, type Query } from "@/lib/section";
import { JobKindChoices } from "@/components/home/JobKindChoices";

/** One question: Freelance or Own? Home and the sidebar ask it in a dialog; this page is the fallback.
 *  Old /jobs/new?kind= links go straight to that section's form. */
export default async function NewJobPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireSession();
  const sp = await searchParams;
  if (sp.kind === "own" || sp.kind === "freelance") redirect(withQuery(newJobHref(sp.kind), sp, ["kind"]));
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Add job</h1>
      <JobKindChoices query={sp} />
    </div>
  );
}
