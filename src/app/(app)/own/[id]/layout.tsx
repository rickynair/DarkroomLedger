import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getJob } from "../_job/data";

/** The 404 check sits above loading.tsx, so an unknown job still answers with a real 404. */
export default async function OwnJobLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  await requireSession();
  if (!(await getJob((await params).id))) notFound();
  return children;
}
