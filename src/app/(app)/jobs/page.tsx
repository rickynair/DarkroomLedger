import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { SECTION_COOKIE, withQuery, type Query } from "@/lib/section";

/** The combined list is gone: old /jobs links land in a section (their ?kind, else the last one used). */
export default async function JobsRedirect({ searchParams }: { searchParams: Promise<Query> }) {
  await requireSession();
  const sp = await searchParams;
  const asked = sp.kind === "own" || sp.kind === "freelance" ? sp.kind : null;
  const kind = asked ?? ((await cookies()).get(SECTION_COOKIE)?.value === "own" ? "own" : "freelance");
  redirect(withQuery(`/${kind}`, sp, ["kind"]));
}
