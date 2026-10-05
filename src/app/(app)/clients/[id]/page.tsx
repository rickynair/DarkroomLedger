import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getClient } from "@/lib/clients";
import { normalisePhone, waLink } from "@/lib/whatsapp";
import { ClientForm } from "../ClientForm";
import { DeleteClientButton } from "../DeleteClientButton";
import { updateClient } from "../actions";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const client = await getClient(id);
  if (!client) notFound();
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Edit client</h1>
      {client.phone && (
        <div className="flex flex-wrap gap-2" data-testid="client-contact">
          {waLink(client.phone) && (
            <a href={waLink(client.phone)!} target="_blank" rel="noopener" className="btn btn-ghost" data-testid="client-whatsapp">WhatsApp</a>
          )}
          <a href={`tel:${normalisePhone(client.phone) ? `+${normalisePhone(client.phone)}` : client.phone.replace(/[^\d+]/g, "")}`}
            className="btn btn-ghost" data-testid="client-call">Call {client.phone}</a>
        </div>
      )}
      <ClientForm action={updateClient.bind(null, id)} client={client} />
      <DeleteClientButton id={id} />
    </div>
  );
}
