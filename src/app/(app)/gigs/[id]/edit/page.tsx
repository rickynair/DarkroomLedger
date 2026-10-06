import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getGig } from "@/lib/gigs";
import { listGigClientOptions } from "@/lib/clients";
import { GigForm } from "../../GigForm";
import { deleteGig } from "../../actions";

export default async function EditGig({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ client?: string | string[] }> }) {
  await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const gig = await getGig(Number(id));
  if (!gig) notFound();
  const clients = await listGigClientOptions();
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Edit freelance job</h1>
      <GigForm gig={gig} clients={clients} initialClientId={raw ? Number(raw) : null} />
      <form action={deleteGig} className="card grid gap-2">
        <input type="hidden" name="id" value={gig.id} />
        <p className="text-sm text-muted">Deleting removes this job permanently.</p>
        <button className="btn btn-danger" data-testid="gig-delete">Delete job</button>
      </form>
    </div>
  );
}
