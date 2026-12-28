import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { newJobHref, withQuery, type Query } from "@/lib/section";

/** One question: Freelance or Own? Old /jobs/new?kind= links go straight to that section's form. */
export default async function NewJobPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireSession();
  const sp = await searchParams;
  if (sp.kind === "own" || sp.kind === "freelance") redirect(withQuery(newJobHref(sp.kind), sp, ["kind"]));
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Add job</h1>
      <div className="grid gap-2 md:grid-cols-2">
        <Link href={withQuery(newJobHref("freelance"), sp)} data-testid="newjob-kind-freelance" className="card grid gap-1 hover:bg-surface2"><span className="font-semibold">Freelance</span><span className="text-sm text-muted">Someone else hired you</span></Link>
        <Link href={withQuery(newJobHref("own"), sp)} data-testid="newjob-kind-own" className="card grid gap-1 hover:bg-surface2"><span className="font-semibold">Own job</span><span className="text-sm text-muted">Your own client</span></Link>
      </div>
    </div>
  );
}
