import { redirect } from "next/navigation";
import { newJobHref, withQuery, type Query } from "@/lib/section";

export default async function NewOwnRedirect({ searchParams }: { searchParams: Promise<Query> }) {
  redirect(withQuery(newJobHref("own"), await searchParams, ["kind"]));
}
