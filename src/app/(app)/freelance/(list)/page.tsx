import { JobList, type ListParams } from "../../jobs/JobList";

export default function FreelancePage({ searchParams }: { searchParams: Promise<ListParams> }) {
  return <JobList kind="freelance" searchParams={searchParams} />;
}
