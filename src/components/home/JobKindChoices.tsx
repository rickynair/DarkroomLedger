import Link from "next/link";
import { newJobHref, withQuery, type Query } from "@/lib/section";

/** The one question before a new job: Freelance or Own? Used by the Add job dialog and /jobs/new. */
export function JobKindChoices({ query = {}, onPick }: { query?: Query; onPick?: () => void }) {
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {([["freelance", "Freelance", "Someone else hired you"], ["own", "Own job", "Your own client"]] as const).map(([kind, label, caption]) => (
        <Link key={kind} href={withQuery(newJobHref(kind), query)} onClick={onPick} data-testid={`newjob-kind-${kind}`}
          className="card grid content-center gap-1 min-h-20 hover:bg-surface2">
          <span className="font-semibold">{label}</span>
          <span className="text-sm text-muted">{caption}</span>
        </Link>
      ))}
    </div>
  );
}
