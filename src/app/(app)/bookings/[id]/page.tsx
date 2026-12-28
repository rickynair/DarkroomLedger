import { notFound, redirect } from "next/navigation";
import { withQuery, type Query } from "@/lib/section";

/** The job page lives at /own/[id]; old links (invoices, calendar entries, bookmarks) land there with their query. */
export default async function BookingRedirect({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  redirect(withQuery(`/own/${id}`, await searchParams));
}
