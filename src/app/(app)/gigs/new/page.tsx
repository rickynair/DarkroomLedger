import { requireSession } from "@/lib/auth";
import { listGigClientOptions } from "@/lib/clients";
import { GigForm } from "../GigForm";

export default async function NewGig({ searchParams }: { searchParams: Promise<{ client?: string | string[] }> }) {
  await requireSession();
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const clients = await listGigClientOptions();
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">New freelance job</h1>
      <GigForm clients={clients} initialClientId={raw ? Number(raw) : null} />
    </div>
  );
}
