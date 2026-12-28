import { redirect } from "next/navigation";
import { newJobHref, withQuery, type Query } from "@/lib/section";

export default async function NewFreelanceRedirect({ searchParams }: { searchParams: Promise<Query> }) {
  redirect(withQuery(newJobHref("freelance"), await searchParams, ["kind"]));
}
