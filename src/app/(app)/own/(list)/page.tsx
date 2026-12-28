import { JobList, type ListParams } from "../../jobs/JobList";

export default function OwnPage({ searchParams }: { searchParams: Promise<ListParams> }) {
  return <JobList kind="own" searchParams={searchParams} />;
}
