import { notFound, redirect } from "next/navigation";
import { withQuery, type Query } from "@/lib/section";

export default async function OwnJobRedirect({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  redirect(withQuery(`/bookings/${id}`, await searchParams));
}
