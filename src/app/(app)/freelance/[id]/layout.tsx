import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { queryOne } from "@/lib/db";

/** The 404 check sits above loading.tsx, so an unknown job still answers with a real 404. */
export default async function FreelanceJobLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id) || !(await queryOne("select 1 from freelance_gigs where id = $1", [Number(id)]))) notFound();
  return children;
}
