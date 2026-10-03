import { requireSession } from "@/lib/auth";
import { ClientForm } from "../ClientForm";
import { createClient } from "../actions";

export default async function NewClientPage() {
  await requireSession();
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">New client</h1>
      <ClientForm action={createClient} />
    </div>
  );
}
